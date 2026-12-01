import Link from "next/link";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import { formatNumber } from "@/app/lib/utils";
import { Building2, Users, FileText, DollarSign, ExternalLink, ChevronRight } from "lucide-react";
import { cn } from "@/app/lib/utils";

interface SocietyRow {
  _id: string;
  name: string;
  slug: string;
  address: string;
  monthlyMaintenance: number;
  createdAt: string | Date;
  memberCount: number;
  billCount: number;
  outstandingPaise: number;
}

interface SocietyTableProps {
  societies: SocietyRow[];
}

export default function SocietyTable({ societies }: SocietyTableProps) {
  if (!societies.length) {
    return (
      <div className="px-5 py-12 text-center">
        <Building2 className="mx-auto h-8 w-8 text-muted-foreground/60" />
        <p className="mt-3 text-sm font-medium text-foreground">No societies yet</p>
        <p className="mt-1 text-xs text-muted-foreground">Societies will appear here as they are created.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
            <th className="px-5 py-3">Society</th>
            <th className="px-5 py-3 hidden md:table-cell">Members</th>
            <th className="px-5 py-3 hidden lg:table-cell">Bills</th>
            <th className="px-5 py-3 hidden lg:table-cell">Outstanding</th>
            <th className="px-5 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60 text-[13px]">
          {societies.map((society) => (
            <tr key={society._id} className="transition-colors hover:bg-muted/25">
              <td className="px-5 py-3.5">
                <Link
                  href={`/main-admin/societies/${society._id}`}
                  className="flex items-center gap-3"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{society.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {society.slug} • {society.address || "No address"}
                    </p>
                  </div>
                </Link>
              </td>
              <td className="px-5 py-3.5 hidden md:table-cell">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Users className="h-3.5 w-3.5" />
                  <span>{formatNumber(society.memberCount)}</span>
                </div>
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <FileText className="h-3.5 w-3.5" />
                  <span>{formatNumber(society.billCount)}</span>
                </div>
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <DollarSign className="h-3.5 w-3.5" />
                  <span className="font-medium text-foreground tabular-nums">
                    {formatINRFromPaise(society.outstandingPaise)}
                  </span>
                </div>
              </td>
              <td className="px-5 py-3.5 text-right">
                <Link
                  href={`/main-admin/societies/${society._id}`}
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