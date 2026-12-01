import Link from "next/link";
import { formatDate } from "@/app/lib/types";
import { Users, Mail, Phone, MapPin, ChevronRight } from "lucide-react";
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
  societyId: string;
}

export default function SocietyDetailTable({ members, societyId }: SocietyDetailTableProps) {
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
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
            <th className="px-5 py-3">Member</th>
            <th className="px-5 py-3 hidden md:table-cell">Flat</th>
            <th className="px-5 py-3 hidden lg:table-cell">Role</th>
            <th className="px-5 py-3 hidden lg:table-cell">Joined</th>
            <th className="px-5 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60 text-[13px]">
          {members.map((member) => (
            <tr key={member._id} className="transition-colors hover:bg-muted/25">
              <td className="px-5 py-3.5">
                <Link
                  href={`/main-admin/users/${member.user._id}`}
                  className="flex items-center gap-3"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
                    <Users className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{member.user.name}</p>
                    <p className="truncate flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Mail className="h-3 w-3" />
                      {member.user.email}
                    </p>
                  </div>
                </Link>
              </td>
              <td className="px-5 py-3.5 hidden md:table-cell">
                <span className="font-medium text-foreground">{member.flat}</span>
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium",
                    member.role === "owner"
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
                      : member.role === "admin"
                      ? "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {member.role}
                </span>
              </td>
              <td className="px-5 py-3.5 hidden lg:table-cell text-muted-foreground">
                {formatDate(member.joinedAt)}
              </td>
              <td className="px-5 py-3.5 text-right">
                <Link
                  href={`/main-admin/users/${member.user._id}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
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