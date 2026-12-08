export const REPORT_TYPES = [
  "pending_maintenance",
  "resident_list",
  "flat_wise_statement",
  "payment_history",
  "outstanding_dues",
  "payment_receipt",
  "complaint_list",
  "notice_list",
  "monthly_income_expense",
  "financial_summary",
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

export type ReportParams = {
  reportType: ReportType;
  title?: string;
  month?: string; // YYYY-MM
  from?: string;  // YYYY-MM-DD
  to?: string;    // YYYY-MM-DD
  userId?: string; // admin-only target (optional)
  paymentId?: string;
  limit?: number;
};

export const REPORT_LABELS: Record<ReportType, string> = {
  pending_maintenance: "Pending Maintenance Bills",
  resident_list: "Resident List",
  flat_wise_statement: "Flat-wise Maintenance Statement",
  payment_history: "Payment History",
  outstanding_dues: "Outstanding Dues",
  payment_receipt: "Payment Receipt",
  complaint_list: "Complaint List / Summary",
  notice_list: "Society Announcements & Notices",
  monthly_income_expense: "Monthly Income & Expense",
  financial_summary: "Financial Summary",
};

export function isReportType(value: unknown): value is ReportType {
  return typeof value === "string" && (REPORT_TYPES as readonly string[]).includes(value);
}
