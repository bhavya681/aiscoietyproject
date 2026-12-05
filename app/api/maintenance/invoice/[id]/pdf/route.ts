import type { NextRequest } from "next/server";
import { apiError } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { canManageSociety, getSocietyContext } from "@/app/lib/society";
import { connectDB as dbConnect } from "@/app/lib/mongodb";
import Bill from "@/app/models/Bill";
import { buildInvoicePdf } from "@/app/lib/pdfDocuments";

function money(paise: number) { return `Rs ${(Number(paise || 0) / 100).toFixed(2)}`; }

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const societyResult = await getSocietyContext(request);
    if (!societyResult.ok) return apiError(societyResult.message, societyResult.status);
    const { context } = societyResult;
    const { id } = await params;
    if (!isValidObjectId(id)) return apiError("Invalid invoice id.", 400);
    await dbConnect();

    const ownerFilter: Record<string, unknown> = canManageSociety(context.membershipRole)
      ? { _id: id, societyId: context.societyId }
      : { _id: id, userId: context.auth.userId, societyId: context.societyId };

    const bill: any = await Bill.findOne(ownerFilter).populate("userId", "name email flatNumber").populate("societyId", "name").lean();
    if (!bill) return apiError("Invoice not found.", 404);

    const principal = Number(bill.principalPaise ?? 0);
    const paidPrincipal = Number(bill.paidPrincipalPaise ?? 0);
    const interest = Number(bill.interestPaise ?? 0);
    const paidInterest = Number(bill.paidInterestPaise ?? 0);
    const waivedInterest = Number(bill.waivedInterestPaise ?? 0);
    const penalty = Number(bill.penaltyPaise ?? 0);
    const paidPenalty = Number(bill.paidPenaltyPaise ?? 0);
    const waivedPenalty = Number(bill.waivedPenaltyPaise ?? 0);
    const interestDue = Math.max(0, interest - paidInterest - waivedInterest);
    const penaltyDue = Math.max(0, penalty - paidPenalty - waivedPenalty);
    const totalDue = Math.max(0, principal - paidPrincipal) + interestDue + penaltyDue;

    const bytes = await buildInvoicePdf({
      invoiceNumber: bill.billNumber ?? String(bill._id),
      societyName: bill.societyId?.name ?? "Society",
      memberName: bill.userId?.name ?? "Member",
      flatNumber: bill.userId?.flatNumber ?? bill.flat ?? "",
      billingPeriod: bill.billingPeriod ?? "",
      issueDate: new Date(bill.issueDate ?? bill.createdAt ?? Date.now()).toISOString().slice(0,10),
      dueDate: new Date(bill.dueDate).toISOString().slice(0,10),
      status: bill.status ?? "",
      rows: [
        { label: "Principal", value: money(principal) },
        { label: "Paid principal", value: money(paidPrincipal) },
        { label: "Outstanding principal", value: money(Math.max(0, principal - paidPrincipal)) },
        { label: "Interest", value: money(interest) },
        { label: "Paid interest", value: money(paidInterest) },
        { label: "Waived interest", value: money(waivedInterest) },
        { label: "Interest due", value: money(interestDue) },
        { label: "Penalty / late fee", value: money(penalty) },
        { label: "Paid penalty", value: money(paidPenalty) },
        { label: "Waived penalty", value: money(waivedPenalty) },
        { label: "Penalty due", value: money(penaltyDue) },
        { label: "Total due", value: money(totalDue), bold: true },
      ],
      notes: bill.notes ?? bill.metadata?.notes ?? "",
    });

    return new Response(Buffer.from(bytes), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename=\"invoice-${bill.billNumber ?? String(bill._id)}.pdf\"`, "cache-control": "no-store" },
    });
  } catch (error) {
    console.error("Invoice PDF error:", error);
    return apiError("Internal server error.", 500);
  }
}
