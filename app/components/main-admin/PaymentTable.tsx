import { formatINRFromPaise } from "@/app/lib/money";
import DataTable from "@/app/components/main-admin/DataTable";
import { Receipt, ChevronRight } from "lucide-react";
import Link from "next/link";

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

function statusBadge(status: string) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        status === "confirmed" ? "bg-emerald-100 text-emerald-800" :
        status === "pending" ? "bg-amber-100 text-amber-800" :
        "bg-destructive-100 text-destructive-800"
      }`}
    >
      {status}
    </span>
  );
}

function viewLink(societyId: string, id: string) {
  return (
    <Link
      href={`/main-admin/societies/${societyId}/financials/${id}`}
      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
    >
      <span>View</span>
      <ChevronRight className="h-3.5 w-3.5" />
    </Link>
  );
}

export default function PaymentTable({ payments, societyId }: PaymentTableProps) {
  const columns = [
    {
      key: "receipt",
      header: "Receipt",
      mobileLabel: "Receipt",
      render: (row: PaymentRow) => (
        <Link
          href={`/main-admin/societies/${societyId}/financials/${row._id}`}
          className="flex items-center gap-3"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
            <Receipt className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{row.receiptNumber}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {row.transactionRef || "No reference"}
            </p>
          </div>
        </Link>
      ),
    },
    {
      key: "date",
      header: "Date",
      mobileLabel: "Date",
      className: "hidden md:table-cell",
      render: (row: PaymentRow) => <span className="text-muted-foreground">{row.date}</span>,
    },
    {
      key: "flat",
      header: "Flat",
      mobileLabel: "Flat",
      className: "hidden lg:table-cell",
      render: (row: PaymentRow) => <span className="text-muted-foreground">{row.flat}</span>,
    },
    {
      key: "amount",
      header: "Amount",
      mobileLabel: "Amount",
      render: (row: PaymentRow) => (
        <span className="font-medium text-foreground tabular-nums">{formatINRFromPaise(row.amount)}</span>
      ),
    },
    {
      key: "principal",
      header: "Principal",
      mobileLabel: "Principal",
      className: "hidden lg:table-cell",
      render: (row: PaymentRow) => (
        <span className="text-muted-foreground tabular-nums">{formatINRFromPaise(row.principalPaid)}</span>
      ),
    },
    {
      key: "interest",
      header: "Interest",
      mobileLabel: "Interest",
      className: "hidden lg:table-cell",
      render: (row: PaymentRow) => (
        <span className="text-muted-foreground tabular-nums">{formatINRFromPaise(row.interestPaid)}</span>
      ),
    },
    {
      key: "method",
      header: "Method",
      mobileLabel: "Method",
      className: "hidden xl:table-cell",
      render: (row: PaymentRow) => (
        <span className="text-muted-foreground capitalize">{row.method}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      mobileLabel: "Status",
      className: "hidden xl:table-cell",
      render: (row: PaymentRow) => statusBadge(row.status),
    },
    {
      key: "actions",
      header: "Actions",
      mobileLabel: "View",
      className: "text-right",
      render: (row: PaymentRow) => viewLink(societyId, row._id),
    },
  ];

  if (!payments.length) {
    return (
      <div className="px-5 py-12 text-center">
        <Receipt className="mx-auto h-8 w-8 text-muted-foreground/60" />
        <p className="mt-3 text-sm font-medium text-foreground">No payments yet</p>
        <p className="mt-1 text-xs text-muted-foreground">Payments will appear here as they are recorded.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <DataTable
        columns={columns}
        data={payments}
        keyExtractor={(row) => row._id}
        className="w-full text-left"
      />
    </div>
  );
}
