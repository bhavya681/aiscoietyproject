import { connectDB } from "@/app/lib/mongodb";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";
import Membership from "@/app/models/Membership";
import Payment from "@/app/models/Payment";
import User from "@/app/models/User";
import Society from "@/app/models/Society";
import type { AuthUser } from "@/app/lib/auth";
import { formatINRFromPaise } from "@/app/lib/money";
import { isReportType, REPORT_LABELS, type ReportParams, type ReportType } from "./reportRegistry";

export type ReportColumn = { key: string; label: string; align?: "left" | "right" };
export type ReportRow = Record<string, string | number>;
export type ReportDocument = {
  reportType: ReportType;
  title: string;
  societyName: string;
  societyAddress?: string;
  generatedAt: string;
  periodLabel?: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  summary?: { label: string; value: string }[];
  notes?: string;
  filename: string;
};

function ym(input?: string) {
  if (!input) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(input.trim());
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]), label: input.trim() };
}
function inMonth(date: Date, year: number, month: number) {
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month;
}
function fmtDate(v?: string | Date | null) {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
function periodLabel(params: ReportParams) {
  const m = ym(params.month);
  if (m) {
    const d = new Date(Date.UTC(m.year, m.month - 1, 1));
    return d.toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  }
  if (params.from || params.to) return `${params.from ?? "..."} to ${params.to ?? "..."}`;
  return undefined;
}
async function getSociety(societyId: string) {
  const s = (await Society.findById(societyId).select("name address slug").lean()) as any;
  return { name: s?.name ?? "Society", address: s?.address ?? "", slug: s?.slug ?? "" };
}
function assertSociety(user: AuthUser): string {
  if (!user.societyId) throw Object.assign(new Error("No active society selected."), { status: 400 });
  return user.societyId;
}
function isAdmin(user: AuthUser) {
  return user.societyRole === "owner" || user.societyRole === "admin";
}
function ensureCanViewOthers(user: AuthUser) {
  if (!isAdmin(user)) throw Object.assign(new Error("Only society admins can generate this report."), { status: 403 });
}
function filenameSafe(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "report";
}

export async function buildReportDocument(user: AuthUser, params: ReportParams): Promise<ReportDocument> {
  if (!isReportType(params.reportType)) throw Object.assign(new Error("Unsupported report type."), { status: 400 });
  const societyId = assertSociety(user);
  await connectDB();
  const society = await getSociety(societyId);
  const generatedAt = new Date().toISOString();
  const base = {
    reportType: params.reportType,
    title: params.title?.trim() || REPORT_LABELS[params.reportType],
    societyName: society.name,
    societyAddress: society.address,
    generatedAt,
    periodLabel: periodLabel(params),
  };

  switch (params.reportType) {
    case "pending_maintenance": {
      const filter: any = { societyId, status: { $in: ["pending", "overdue"] } };
      if (!isAdmin(user)) filter.userId = user.userId;
      const records = (await Maintenance.find(filter).sort({ dueDate: 1 }).limit(params.limit ?? 500).lean()) as any[];
      const userIds = [...new Set(records.map((r) => String(r.userId)))];
      const users = userIds.length ? ((await User.find({ _id: { $in: userIds } }).select("_id name email flatNumber").lean()) as any[]) : [];
      const userMap = new Map(users.map((u) => [String(u._id), u]));
      const filtered = records.filter((r) => { const m = ym(params.month); if (!m) return true; return r.dueDate && inMonth(new Date(r.dueDate), m.year, m.month); });
      const rows = filtered.map((r, i) => {
        const u = userMap.get(String(r.userId));
        const amt = Number(r.pendingAmount ?? 0);
        return { sr: i + 1, flat: u?.flatNumber ?? "-", resident: u?.name ?? "Member", amount: `Rs ${amt.toFixed(2)}`, dueDate: fmtDate(r.dueDate), status: String(r.status ?? "") };
      });
      const total = filtered.reduce((s, r) => s + Number(r.pendingAmount ?? 0), 0);
      return { ...base, columns: [
        { key: "sr", label: "#", align: "right" },
        { key: "flat", label: "Flat" },
        { key: "resident", label: "Resident Name" },
        { key: "amount", label: "Outstanding", align: "right" },
        { key: "dueDate", label: "Due Date" },
        { key: "status", label: "Status" },
      ], rows, summary: [
        { label: "Total pending records", value: String(rows.length) },
        { label: "Total outstanding amount", value: `Rs ${total.toFixed(2)}` },
      ], notes: rows.length === 0 ? "No unpaid maintenance records found for the selected criteria." : undefined, filename: `${filenameSafe(base.title)}.pdf` };
    }
    case "outstanding_dues": {
      const filter: any = { societyId, status: { $in: ["issued", "partially_paid", "overdue"] }, outstandingPaise: { $gt: 0 } };
      if (!isAdmin(user)) filter.userId = user.userId;
      const bills = (await Bill.find(filter).sort({ dueDate: 1 }).limit(params.limit ?? 500).lean()) as any[];
      const userIds = [...new Set(bills.map((b) => String(b.userId)).filter(Boolean))];
      const users = userIds.length ? ((await User.find({ _id: { $in: userIds } }).select("_id name flatNumber").lean()) as any[]) : [];
      const userMap = new Map(users.map((u) => [String(u._id), u]));
      const filtered = bills.filter((b) => { const m = ym(params.month); if (!m) return true; return b.billingPeriod === m.label || (b.dueDate && inMonth(new Date(b.dueDate), m.year, m.month)); });
      const rows = filtered.map((b, i) => { const u = userMap.get(String(b.userId)); return { sr: i + 1, flat: b.flat || u?.flatNumber || "-", resident: u?.name || "Member", period: b.billingPeriod || "-", dueDate: fmtDate(b.dueDate), outstanding: formatINRFromPaise(Number(b.outstandingPaise ?? 0)), status: String(b.status ?? "") }; });
      const total = filtered.reduce((s, b) => s + Number(b.outstandingPaise ?? 0), 0);
      return { ...base, columns: [
        { key: "sr", label: "#", align: "right" }, { key: "flat", label: "Flat" }, { key: "resident", label: "Resident" }, { key: "period", label: "Period" }, { key: "dueDate", label: "Due Date" }, { key: "outstanding", label: "Outstanding", align: "right" }, { key: "status", label: "Status" },
      ], rows, summary: [{ label: "Total dues", value: String(rows.length) }, { label: "Total outstanding", value: formatINRFromPaise(total) }], notes: rows.length === 0 ? "No outstanding dues found for the selected criteria." : undefined, filename: `${filenameSafe(base.title)}.pdf` };
    }
    case "resident_list": {
      ensureCanViewOthers(user);
      const memberships = (await Membership.find({ societyId, status: "active" }).lean()) as any[];
      const userIds = memberships.map((m) => String(m.userId));
      const users = userIds.length ? ((await User.find({ _id: { $in: userIds } }).select("_id name email phone flatNumber").lean()) as any[]) : [];
      const userMap = new Map(users.map((u) => [String(u._id), u]));
      const rows = memberships.map((m) => { const u = userMap.get(String(m.userId)); return { name: u?.name ?? "-", flat: u?.flatNumber ?? m.flat ?? "-", email: u?.email ?? "-", phone: u?.phone ?? "-", role: String(m.role ?? "resident") }; })
        .sort((a, b) => String(a.flat).localeCompare(String(b.flat), undefined, { numeric: true }))
        .map((r, i) => ({ sr: i + 1, ...r }));
      return { ...base, columns: [{ key: "sr", label: "#", align: "right" }, { key: "name", label: "Name" }, { key: "flat", label: "Flat" }, { key: "email", label: "Email" }, { key: "phone", label: "Phone" }, { key: "role", label: "Role" }], rows, summary: [{ label: "Total residents", value: String(rows.length) }], notes: rows.length === 0 ? "No active members found." : undefined, filename: `${filenameSafe(base.title)}.pdf` };
    }
    case "payment_history": {
      const filter: any = { societyId };
      if (!isAdmin(user)) filter.userId = user.userId;
      else if (params.userId) filter.userId = params.userId;
      const payments = (await Payment.find(filter).sort({ createdAt: -1 }).limit(params.limit ?? 200).lean()) as any[];
      const userIds = [...new Set(payments.map((p) => String(p.userId)))];
      const users = userIds.length ? ((await User.find({ _id: { $in: userIds } }).select("_id name flatNumber").lean()) as any[]) : [];
      const userMap = new Map(users.map((u) => [String(u._id), u]));
      const filtered = payments.filter((p) => { const m = ym(params.month); if (!m) return true; const d = new Date(p.paymentDate ?? p.createdAt); return inMonth(d, m.year, m.month); });
      const rows = filtered.map((p, i) => { const u = userMap.get(String(p.userId)); return { sr: i + 1, date: fmtDate(p.paymentDate ?? p.createdAt), resident: u?.name ?? "Member", flat: u?.flatNumber ?? "-", amount: formatINRFromPaise(Number(p.amountPaise ?? 0)), method: String(p.paymentMethod ?? "-"), status: String(p.status ?? "-"), reference: String(p.transactionId ?? p._id) }; });
      const total = filtered.filter((p) => p.status === "success").reduce((s, p) => s + Number(p.amountPaise ?? 0), 0);
      return { ...base, columns: [{ key: "sr", label: "#", align: "right" }, { key: "date", label: "Date" }, { key: "resident", label: "Resident" }, { key: "flat", label: "Flat" }, { key: "amount", label: "Amount", align: "right" }, { key: "method", label: "Method" }, { key: "status", label: "Status" }, { key: "reference", label: "Reference" }], rows, summary: [{ label: "Payments listed", value: String(rows.length) }, { label: "Total successful", value: formatINRFromPaise(total) }], notes: rows.length === 0 ? "No payments found for the selected criteria." : undefined, filename: `${filenameSafe(base.title)}.pdf` };
    }
    case "flat_wise_statement": {
      ensureCanViewOthers(user);
      const bills = (await Bill.find({ societyId }).sort({ flat: 1, dueDate: -1 }).limit(params.limit ?? 1000).lean()) as any[];
      const filtered = bills.filter((b) => { const m = ym(params.month); if (!m) return true; return b.billingPeriod === m.label || (b.dueDate && inMonth(new Date(b.dueDate), m.year, m.month)); });
      const map = new Map<string, { flat: string; billed: number; paid: number; outstanding: number; count: number }>();
      for (const b of filtered) {
        const flat = String(b.flat || "Unassigned");
        const cur = map.get(flat) ?? { flat, billed: 0, paid: 0, outstanding: 0, count: 0 };
        cur.billed += Number(b.principalPaise ?? 0) + Number(b.interestPaise ?? 0) + Number(b.penaltyPaise ?? 0);
        cur.paid += Number(b.paidPrincipalPaise ?? 0) + Number(b.paidInterestPaise ?? 0) + Number(b.paidPenaltyPaise ?? 0);
        cur.outstanding += Number(b.outstandingPaise ?? 0);
        cur.count += 1;
        map.set(flat, cur);
      }
      const rows = [...map.values()].sort((a, b) => a.flat.localeCompare(b.flat, undefined, { numeric: true })).map((r, i) => ({ sr: i + 1, flat: r.flat, bills: r.count, billed: formatINRFromPaise(r.billed), paid: formatINRFromPaise(r.paid), outstanding: formatINRFromPaise(r.outstanding) }));
      const totals = [...map.values()].reduce((a, r) => ({ billed: a.billed + r.billed, paid: a.paid + r.paid, outstanding: a.outstanding + r.outstanding }), { billed: 0, paid: 0, outstanding: 0 });
      return { ...base, title: params.title?.trim() || "Flat-wise Maintenance Statement", columns: [{ key: "sr", label: "#", align: "right" }, { key: "flat", label: "Flat" }, { key: "bills", label: "Bills", align: "right" }, { key: "billed", label: "Billed", align: "right" }, { key: "paid", label: "Paid", align: "right" }, { key: "outstanding", label: "Outstanding", align: "right" }], rows, summary: [{ label: "Flats", value: String(rows.length) }, { label: "Total billed", value: formatINRFromPaise(totals.billed) }, { label: "Total paid", value: formatINRFromPaise(totals.paid) }, { label: "Total outstanding", value: formatINRFromPaise(totals.outstanding) }], notes: rows.length === 0 ? "No billing data found for the selected criteria." : undefined, filename: `${filenameSafe(base.title || "flat-wise-statement")}.pdf` };
    }
    case "monthly_income_expense":
    case "financial_summary": {
      ensureCanViewOthers(user);
      const bills = (await Bill.find({ societyId }).lean()) as any[];
      const payments = (await Payment.find({ societyId, status: "success" }).lean()) as any[];
      const m = ym(params.month);
      const filteredBills = bills.filter((b) => !m || b.billingPeriod === m.label || (b.issueDate && inMonth(new Date(b.issueDate), m.year, m.month)));
      const filteredPayments = payments.filter((p) => { if (!m) return true; const d = new Date(p.paymentDate ?? p.createdAt); return inMonth(d, m.year, m.month); });
      const billed = filteredBills.reduce((s, b) => s + Number(b.principalPaise ?? 0) + Number(b.interestPaise ?? 0) + Number(b.penaltyPaise ?? 0), 0);
      const collected = filteredPayments.reduce((s, p) => s + Number(p.amountPaise ?? 0), 0);
      const outstanding = filteredBills.reduce((s, b) => s + Number(b.outstandingPaise ?? 0), 0);
      const overdue = filteredBills.filter((b) => b.status === "overdue" || b.status === "partially_paid").length;
      return { ...base, columns: [{ key: "metric", label: "Metric" }, { key: "value", label: "Value", align: "right" }], rows: [
        { metric: "Total billed", value: formatINRFromPaise(billed) },
        { metric: "Total collected (successful payments)", value: formatINRFromPaise(collected) },
        { metric: "Total outstanding", value: formatINRFromPaise(outstanding) },
        { metric: "Bills generated", value: String(filteredBills.length) },
        { metric: "Overdue / partially paid bills", value: String(overdue) },
        { metric: "Successful payments", value: String(filteredPayments.length) },
      ], summary: [{ label: "Net collected", value: formatINRFromPaise(collected) }, { label: "Outstanding", value: formatINRFromPaise(outstanding) }], notes: "Financial figures are calculated from recorded bills and successful payments.", filename: `${filenameSafe(base.title)}.pdf` };
    }
    case "payment_receipt": {
      if (!params.paymentId) throw Object.assign(new Error("paymentId is required for a payment receipt."), { status: 400 });
      const filter: any = { _id: params.paymentId, societyId };
      if (!isAdmin(user)) filter.userId = user.userId;
      const payment = (await Payment.findOne(filter).lean()) as any;
      if (!payment) throw Object.assign(new Error("Receipt not found."), { status: 404 });
      const u = (await User.findById(payment.userId).select("name flatNumber email").lean()) as any;
      return { ...base, title: params.title?.trim() || "Payment Receipt", columns: [{ key: "field", label: "Field" }, { key: "value", label: "Value" }], rows: [
        { field: "Receipt / Transaction ID", value: String(payment.transactionId ?? payment._id) },
        { field: "Resident", value: u?.name ?? "Member" },
        { field: "Flat", value: u?.flatNumber ?? "-" },
        { field: "Amount", value: formatINRFromPaise(Number(payment.amountPaise ?? 0)) },
        { field: "Payment method", value: String(payment.paymentMethod ?? "-") },
        { field: "Status", value: String(payment.status ?? "-") },
        { field: "Payment date", value: fmtDate(payment.paymentDate ?? payment.createdAt) },
      ], summary: [{ label: "Amount paid", value: formatINRFromPaise(Number(payment.amountPaise ?? 0)) }], filename: `receipt-${filenameSafe(String(payment.transactionId ?? payment._id))}.pdf` };
    }
    case "complaint_list":
      return { ...base, columns: [{ key: "info", label: "Information" }, { key: "value", label: "Details" }], rows: [{ info: "Status", value: "Complaint records are not available in the current system data." }], notes: "No complaint module/data source is configured for this society yet. This report can be enabled once complaint records are stored in the system.", filename: `${filenameSafe(base.title)}.pdf` };
    case "notice_list":
      return { ...base, columns: [{ key: "info", label: "Information" }, { key: "value", label: "Details" }], rows: [{ info: "Status", value: "Announcement/notice records are not available in the current system data." }], notes: "No announcements module/data source is configured for this society yet. This report can be enabled once notices are stored in the system.", filename: `${filenameSafe(base.title)}.pdf` };
    default:
      throw Object.assign(new Error("Unsupported report type."), { status: 400 });
  }
}
