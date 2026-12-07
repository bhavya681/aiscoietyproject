import Link from "next/link";
import DataTable from "@/app/components/main-admin/DataTable";
import { FileText, ChevronRight } from "lucide-react";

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

function statusBadge(status: string) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        status === "paid" ? "bg-emerald-100 text-emerald-800" :
        status === "overdue" ? "bg-destructive-100 text-destructive-800" :
        "bg-amber-100 text-amber-800"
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

export default function BillTable({ bills, societyId }: BillTableProps) {
  const columns = [
    {
      key: "bill",
      header: "Bill",
      mobileLabel: "Bill",
      render: (row: BillRow) => (
        <Link
          href={`/main-admin/societies/${societyId}/financials/${row._id}`}
          className="flex items-center gap-3"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
            <FileText className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{row.billNumber}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {row.billingPeriod} • {row.financialYear}
            </p>
          </div>
        </Link>
      ),
    },
    {
      key: "period",
      header: "Period",
      mobileLabel: "Period",
      className: "hidden md:table-cell",
      render: (row: BillRow) => <span className="text-muted-foreground">{row.billingPeriod}</span>,
    },
    {
      key: "flat",
      header: "Flat",
      mobileLabel: "Flat",
      className: "hidden lg:table-cell",
      render: (row: BillRow) => <span className="text-muted-foreground">{row.flat}</span>,
    },
    {
      key: "principal",
      header: "Principal",
      mobileLabel: "Principal",
      className: "hidden lg:table-cell",
      render: (row: BillRow) => (
        <span className="font-medium text-foreground tabular-nums">{row.principal}</span>
      ),
    },
    {
      key: "interest",
      header: "Interest",
      mobileLabel: "Interest",
      className: "hidden lg:table-cell",
      render: (row: BillRow) => (
        <span className="font-medium text-foreground tabular-nums">{row.interest}</span>
      ),
    },
    {
      key: "outstanding",
      header: "Outstanding",
      mobileLabel: "Outstanding",
      className: "hidden xl:table-cell",
      render: (row: BillRow) => (
        <span className="font-medium text-foreground tabular-nums">{row.outstanding}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      mobileLabel: "Status",
      className: "hidden xl:table-cell",
      render: (row: BillRow) => statusBadge(row.status),
    },
    {
      key: "actions",
      header: "Actions",
      mobileLabel: "View",
      className: "text-right",
      render: (row: BillRow) => viewLink(societyId, row._id),
    },
  ];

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
      <DataTable
        columns={columns}
        data={bills}
        keyExtractor={(row) => row._id}
        className="w-full text-left"
      />
    </div>
  );
}
