import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import { runInTransaction } from "@/app/lib/dbTransaction";
import { financialYearForPeriod, isValidBillingPeriod } from "@/app/lib/billingRules";
import { rupeesToPaise, paiseToRupees } from "@/app/lib/money";
import { resolveMaintenanceConfiguration } from "@/app/lib/maintenanceConfiguration";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import Flat from "@/app/models/Flat";
import Society from "@/app/models/Society";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";
import { writeAuditLog } from "@/app/lib/audit";
import { notifyUserBestEffort } from "@/app/lib/notifications";

function billNumber(slug: string, period: string) {
  return `BILL-${slug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || "SOCIETY"}-${period.replace("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

/** Generates one immutable bill and maintenance obligation per approved flat. */
export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request); if (!gate.ok) return gate.response;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const period = typeof body?.billingPeriod === "string" ? body.billingPeriod : "";
  if (!isValidBillingPeriod(period)) return apiError("Billing period must use YYYY-MM.", 400);
  const dueDate = typeof body?.dueDate === "string" ? new Date(body.dueDate) : new Date();
  if (Number.isNaN(dueDate.getTime())) return apiError("Due date is invalid.", 400);
  const reason = typeof body?.reason === "string" && body.reason.trim() ? body.reason.trim() : `Maintenance for ${period}`;
  const fallbackPaise = body?.amount !== undefined ? (() => { try { return rupeesToPaise(body.amount as number | string); } catch { return null; } })() : null;
  const selected = Array.isArray(body?.flatIds) ? body.flatIds.filter((id): id is string => typeof id === "string") : [];
  const [society, rows] = await Promise.all([
    Society.findById(gate.context.societyId).select("slug monthlyMaintenance").lean(),
    FlatMemberAssociation.find({ societyId: gate.context.societyId, status: "approved", ...(selected.length ? { flatId: { $in: selected } } : {}) }).sort({ isPrimary: -1, createdAt: 1 }).lean(),
  ]);
  if (!society) return apiError("Society not found.", 404);
  const byFlat = new Map<string, typeof rows[number]>();
  for (const row of rows) if (!byFlat.has(String(row.flatId)) || row.isPrimary) byFlat.set(String(row.flatId), row);
  const flatIds = [...byFlat.keys()];
  const flats = await Flat.find({ societyId: gate.context.societyId, _id: { $in: flatIds } }).lean();
  const flatMap = new Map(flats.map((flat) => [String(flat._id), flat]));
  const result = await runInTransaction(async (session) => {
    const created: unknown[] = []; const skipped: string[] = [];
    for (const flatId of flatIds) {
      const flat = flatMap.get(flatId); const association = byFlat.get(flatId);
      if (!flat || !association) continue;
      if (await Bill.exists({ societyId: gate.context.societyId, flatId, billingPeriod: period }).session(session ?? null)) { skipped.push(flat.number); continue; }
      const config = await resolveMaintenanceConfiguration({ societyId: gate.context.societyId, flatId, wingId: String(flat.wingId), buildingId: String(flat.buildingId), bhkType: flat.bhkType, onDate: dueDate });
      const amountPaise = config?.amountPaise ?? fallbackPaise ?? (society.monthlyMaintenance ?? 0) * 100;
      if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) { skipped.push(`${flat.number} (no rate)`); continue; }
      const [bill] = await Bill.create([{ societyId: gate.context.societyId, userId: association.userId, associationId: association._id, flatId: flat._id, flat: flat.number, billNumber: billNumber(society.slug, period), billingPeriod: period, financialYear: financialYearForPeriod(period), dueDate, principalPaise: amountPaise, paidPrincipalPaise: 0, outstandingPrincipalPaise: amountPaise, interestPaise: 0, paidInterestPaise: 0, waivedInterestPaise: 0, penaltyPaise: 0, paidPenaltyPaise: 0, waivedPenaltyPaise: 0, totalPayablePaise: amountPaise, outstandingPaise: amountPaise, status: "issued", paymentStatus: "unpaid", createdBy: gate.context.auth.userId, source: "bulk", reason, metadata: { rateConfigurationId: config?._id ?? null, rateSnapshotPaise: amountPaise } }], { session: session ?? undefined });
      await Maintenance.create([{ userId: association.userId, societyId: gate.context.societyId, billId: bill._id, flatId: flat._id, associationId: association._id, billingPeriod: period, rateConfigurationId: config?._id ?? null, rateSnapshotPaise: amountPaise, monthlyAmount: paiseToRupees(amountPaise), pendingAmount: paiseToRupees(amountPaise), dueDate, status: "pending" }], { session: session ?? undefined });
      created.push({ billId: String(bill._id), flatId, flat: flat.number, amountPaise, userId: String(association.userId) });
    }
    await writeAuditLog({ societyId: gate.context.societyId, actorId: gate.context.auth.userId, action: "flat_bills.generated", entityType: "BillBatch", entityId: period, after: { count: created.length, skipped, billingPeriod: period } }, session);
    return { created, skipped };
  });
  // Notify every resident whose bill was sent; clicking it opens their invoice.
  for (const bill of result.created as Array<{ billId: string; flatId: string; flat: string; amountPaise: number; userId: string }>) {
    await notifyUserBestEffort({
      userId: bill.userId,
      societyId: gate.context.societyId,
      type: "bill.generated",
      title: "Maintenance bill issued",
      message: `Your maintenance bill for Flat ${bill.flat} (${period}) of ₹${(bill.amountPaise / 100).toLocaleString("en-IN")} is due on ${dueDate.toISOString().slice(0, 10)}.`,
      metadata: { billId: bill.billId, flatId: bill.flatId, billingPeriod: period, link: `/maintenance/invoice/${bill.billId}` },
      idempotencyKey: `bill-generated:${bill.billId}:${bill.userId}`,
    }).catch(() => undefined);
  }
  return apiSuccess(result, "Flat-level maintenance bills generated.", 201);
}
