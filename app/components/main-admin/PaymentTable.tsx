import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import Link from "next/link";
import { CreditCard, Receipt, ChevronRight } from "lucide-react";

interface PaymentRow {
  _id: string;
  receiptNumber: string;
  date: string;
  flat: string;
  amount: number;
  principalPaid: number;
  interestPaid: number;
  penaltyPaid: number;
  method: string;
  status: string;
  transactionRef: string;
  createdAt: string;
}

interface PaymentTableProps {
  payments: PaymentRow[];
  societyId: string;
}

export default function PaymentTable({ payments, societyId }: PaymentTableProps) {
  if (!payments.length) {
    return (
      <div className="px-5 py-12 text-center">
        <CreditCard className="mx-auto h-8 w-8 text-muted-foreground/60" />
        <p className="mt-3 text-sm font-medium text-foreground">No payments yet</p>
        <p className="mt-1 text-xs text-muted-foreground">Payments will appear here as they are recorded.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
            <th className="px-5 py-3">Receipt</th>
            <th className="px-5 py-3 hidden md:table-cell">Date</th>
            <th className="px-5 py-3 hidden lg:table-cell">Flat</th>
            <th className="px-5 py-3">Amount</th>
            <th className="px-5 py-3 hidden lg:table-cell">Principal</th>
            <th className="px-5 py-3 hidden lg:table-cell">Interest</th>
            <th className="px-5 py-3 hidden xl:table-cell">Method</th>
            <th className="px-5 py-3 hidden xl:table-cell">Status</th>
            <th className="px-5 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60 text-[13px]">
          {payments.map((payment) => (
            <tr key={payment._id} className="transition-colors hover:bg-muted/25">
              <td className="px-5 py-3.5">
                <Link
                  href={`/main-admin/societies/${societyId}/financials/${payment._id}`}
                  className="flex items-center gap-3"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
                    <Receipt className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{payment.receiptNumber}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {payment.transactionRef || "No reference"}
                    </p>
                  </div>
                </Link>
              </td>
              <td className="px-5 py-3.5 hidden md:table-cell text-muted-foreground">
                {formatDate(payment.date)}
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell text-muted-foreground">
                {payment.flat}
              </td>
              <td className="px-5 py-3.5 font-medium text-foreground tabular-nums">
                {formatINRFromPaise(payment.amount)}
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell text-muted-foreground tabular-nums">
                {formatINRFromPaise(payment.principalPaid)}
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell text-muted-foreground tabular-nums">
                {formatINRFromPaise(payment.interestPaid)}
              </td>
              <td className="px-5 py-3.5 hidden xl:table-cell text-muted-foreground capitalize">
                {payment.method}
              </td>
              <td className="px-5 py-3.5 hidden xl:table-cell">
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  payment.status === "confirmed" ? "bg-emerald-100 text-emerald-800" :
                  payment.status === "pending" ? "bg-amber-100 text-amber-800" :
                  "bg-destructive-100 text-destructive-800"
                }`}>
                  {payment.status}
                </span>
              </td>
              <td className="px-5 py-3.5 text-right">
                <Link
                  href={`/main-admin/societies/${societyId}/financials/${payment._id}`}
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