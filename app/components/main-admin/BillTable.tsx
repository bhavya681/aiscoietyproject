import Link from "next/link";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import { Building2, FileText, DollarSign, CreditCard, ChevronRight } from "lucide-react";

interface BillRow {
  _id: string;
  billNumber: string;
  billingPeriod: string;
  financialYear: string;
  issueDate: string | Date;
  dueDate: string | Date;
  flat: string;
  principal: string;
  interest: string;
  paidPrincipal: string;
  paidInterest: string;
  waivedInterest: string;
  interestDue: string;
  outstanding: string;
  totalPayable: string;
  status: string;
  paymentStatus: string;
  source: string;
  createdAt: string | Date;
}

interface BillTableProps {
  bills: BillRow[];
  societyId: string;
}

export default function BillTable({ bills, societyId }: BillTableProps) {
  if (!bills.length) {
    return (
      <div className="px-5 py-12 text-center">
        <FileText className="mx-auto h-8 w-8 text-muted-foreground/60" />
        <p className="mt-3 text-sm font-medium text-foreground">No bills yet</p>
        <p className="mt-1 text-xs text-muted-foreground">Bills will appear here as they are generated.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
            <th className="px-5 py-3">Bill</th>
            <th className="px-5 py-3 hidden md:table-cell">Period</th>
            <th className="px-5 py-3 hidden lg:table-cell">Flat</th>
            <th className="px-5 py-3 hidden lg:table-cell">Principal</th>
            <th className="px-5 py-3 hidden lg:table-cell">Interest</th>
            <th className="px-5 py-3 hidden xl:table-cell">Outstanding</th>
            <th className="px-5 py-3 hidden xl:table-cell">Status</th>
            <th className="px-5 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60 text-[13px]">
          {bills.map((bill) => (
            <tr key={bill._id} className="transition-colors hover:bg-muted/25">
              <td className="px-5 py-3.5">
                <Link
                  href={`/main-admin/societies/${societyId}/financials/${bill._id}`}
                  className="flex items-center gap-3"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{bill.billNumber}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {bill.billingPeriod} • {bill.financialYear}
                    </p>
                  </div>
                </Link>
              </td>
              <td className="px-5 py-3.5 hidden md:table-cell text-muted-foreground">
                {bill.billingPeriod}
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell text-muted-foreground">
                {bill.flat}
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell font-medium text-foreground tabular-nums">
                {bill.principal}
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell font-medium text-foreground tabular-nums">
                {bill.interest}
              </td>
              <td className="px-5 py-3.5 hidden xl:table-cell font-medium text-foreground tabular-nums">
                {bill.outstanding}
              </td>
              <td className="px-5 py-3.5 hidden xl:table-cell">
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  bill.status === "paid" ? "bg-emerald-100 text-emerald-800" :
                  bill.status === "overdue" ? "bg-destructive-100 text-destructive-800" :
                  "bg-amber-100 text-amber-800"
                }`}>
                  {bill.status}
                </span>
              </td>
              <td className="px-5 py-3.5 text-right">
                <Link
                  href={`/main-admin/societies/${societyId}/financials/${bill._id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
                >
                  <span>View</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}