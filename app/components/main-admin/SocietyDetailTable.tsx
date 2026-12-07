import Link from "next/link";
import DataTable from "@/app/components/main-admin/DataTable";
import { formatDate } from "@/app/lib/types";
import { Users, Mail, ChevronRight } from "lucide-react";
import { cn } from "@/app/lib/utils";

interface MemberRow {
  _id: string;
  role: string;
  flat: string;
  joinedAt: string;
  user: {
    _id: string;
    name: string;
    email: string;
    phone: string;
  };
}

interface SocietyDetailTableProps {
  members: MemberRow[];
}

function roleBadge(role: string) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium",
        role === "owner"
          ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
          : role === "admin"
          ? "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
          : "bg-muted text-muted-foreground"
      )}
    >
      {role}
    </span>
  );
}

function viewLink(userId: string) {
  return (
    <Link
      href={`/main-admin/users/${userId}`}
      className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
    >
      <span>View</span>
      <ChevronRight className="h-3.5 w-3.5" />
    </Link>
  );
}

export default function SocietyDetailTable({ members }: SocietyDetailTableProps) {
  const columns = [
    {
      key: "member",
      header: "Member",
      mobileLabel: "Member",
      render: (row: MemberRow) => (
        <Link
          href={`/main-admin/users/${row.user._id}`}
          className="flex items-center gap-3"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
            <Users className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{row.user.name}</p>
            <p className="truncate flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Mail className="h-3 w-3" />
              {row.user.email}
            </p>
          </div>
        </Link>
      ),
    },
    {
      key: "flat",
      header: "Flat",
      mobileLabel: "Flat",
      className: "hidden md:table-cell",
      render: (row: MemberRow) => <span className="font-medium text-foreground">{row.flat}</span>,
    },
    {
      key: "role",
      header: "Role",
      mobileLabel: "Role",
      className: "hidden lg:table-cell",
      render: (row: MemberRow) => roleBadge(row.role),
    },
    {
      key: "joined",
      header: "Joined",
      mobileLabel: "Joined",
      className: "hidden lg:table-cell",
      render: (row: MemberRow) => <span className="text-muted-foreground">{formatDate(row.joinedAt)}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      mobileLabel: "View",
      className: "text-right",
      render: (row: MemberRow) => viewLink(row.user._id),
    },
  ];

  if (!members.length) {
    return (
      <div className="px-5 py-12 text-center">
        <Users className="mx-auto h-8 w-8 text-muted-foreground/60" />
        <p className="mt-3 text-sm font-medium text-foreground">No members yet</p>
        <p className="mt-1 text-xs text-muted-foreground">Members will appear here as they join.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <DataTable
        columns={columns}
        data={members}
        keyExtractor={(row) => row._id}
        className="w-full text-left"
      />
    </div>
  );
}
