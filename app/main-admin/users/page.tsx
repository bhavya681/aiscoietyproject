import { Suspense } from "react";
import Link from "next/link";
import { Users, Shield, UserCheck, UserX, MoreHorizontal, ChevronRight } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";
import DataTable from "@/app/components/main-admin/DataTable";
import FilterBar from "@/app/components/main-admin/FilterBar";

async function getUsersStats() {
  const { default: User } = await import("@/app/models/User");

  const [total, platformAdmins, admins, residents] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ platformAdmin: true }),
    User.countDocuments({ role: "admin" }),
    User.countDocuments({ role: "resident" }),
  ]);

  return {
    total,
    platformAdmins,
    admins,
    residents,
  };
}

interface UserFilter {
  $or?: Array<{ name: { $regex: string; $options: string } } | { email: { $regex: string; $options: string } }>;
  role?: string;
  platformAdmin?: boolean;
  createdAt?: { $gte?: Date; $lte?: Date };
}

interface PopulatedSociety {
  _id: string;
  name: string;
  slug: string;
}

interface PopulatedMembership {
  _id: string;
  userId: string;
  societyId: PopulatedSociety | string;
  role: string;
  flat: string | null;
  status: string;
  createdAt: Date;
}

async function getUsersData(searchParams: URLSearchParams) {
  const { default: User } = await import("@/app/models/User");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: Society } = await import("@/app/models/Society");

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "25");
  const search = searchParams.get("search")?.trim();
  const role = searchParams.get("role");
  const platformAdmin = searchParams.get("platformAdmin");
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");

  interface UserFilter {
  $or?: Array<{ name: { $regex: string; $options: string } } | { email: { $regex: string; $options: string } }>;
  role?: string;
  platformAdmin?: boolean;
  createdAt?: { $gte?: Date; $lte?: Date };
}

const filter: UserFilter = {};
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
    ];
  }
  if (role) filter.role = role;
  if (platformAdmin === "true") filter.platformAdmin = true;
  if (platformAdmin === "false") filter.platformAdmin = false;
  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) filter.createdAt.$gte = new Date(fromDate);
    if (toDate) filter.createdAt.$lte = new Date(toDate);
  }

  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .select("name email phone address role platformAdmin activeSocietyId createdAt")
      .lean(),
    User.countDocuments(filter),
  ]);

  const userIds = users.map(u => u._id);
  const memberships = await Membership.find({ userId: { $in: userIds } })
    .populate<{ societyId: PopulatedSociety }>("societyId", "name slug")
    .lean<PopulatedMembership[]>();

  const membershipsByUser = new Map<string, Array<{
    _id: string;
    societyId: string;
    societyName: string;
    societySlug: string;
    role: string;
    flat: string;
    status: string;
  }>>();

  for (const m of memberships) {
    const userId = String(m.userId);
    const society = m.societyId as PopulatedSociety | string;
    const societyName = typeof society === "object" && society !== null ? society.name : "Unknown";
    const societySlug = typeof society === "object" && society !== null ? society.slug : "unknown";
    if (!membershipsByUser.has(userId)) membershipsByUser.set(userId, []);
    membershipsByUser.get(userId)!.push({
      _id: String(m._id),
      societyId: String(m.societyId),
      societyName,
      societySlug,
      role: m.role,
      flat: m.flat ?? "",
      status: m.status ?? "active",
    });
  }

  const data = users.map((user) => {
    const memberships = membershipsByUser.get(String(user._id)) || [];
    const activeSociety = memberships.find(m => String(m.societyId) === String(user.activeSocietyId));
    const ownedSocieties = memberships.filter(m => m.role === "owner");
    const adminSocieties = memberships.filter(m => m.role === "admin");

    return {
      _id: String(user._id),
      name: user.name,
      email: user.email,
      phone: user.phone,
      address: user.address ?? "",
      role: user.role,
      platformAdmin: user.platformAdmin ?? false,
      activeSocietyId: user.activeSocietyId ? String(user.activeSocietyId) : null,
      activeSociety: activeSociety ? { _id: activeSociety.societyId, name: activeSociety.societyName, slug: activeSociety.societySlug, role: activeSociety.role } : null,
      societies: memberships,
      ownedSocieties,
      adminSocieties,
      createdAt: user.createdAt,
    };
  });

  return { data, total, page, limit };
}

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdminOrRedirect();

  const resolvedSearchParams = await searchParams;
  const searchParamsObj = new URLSearchParams();
  Object.entries(resolvedSearchParams).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(v => searchParamsObj.append(key, v));
    else if (value) searchParamsObj.append(key, value);
  });

  const [stats, usersData] = await Promise.all([
    getUsersStats(),
    getUsersData(searchParamsObj),
  ]);

  const { data, total, page, limit } = usersData;
  const totalPages = Math.ceil(total / limit);

  const search = searchParamsObj.get("search") || "";
  const filterRole = searchParamsObj.get("role") || "";
  const filterPlatformAdmin = searchParamsObj.get("platformAdmin") || "";

  type UserRow = {
    _id: string;
    name: string;
    email: string;
    phone: string;
    address: string;
    role: string;
    platformAdmin: boolean;
    activeSocietyId: string | null;
    activeSociety: { _id: string; name: string; slug: string; role: string } | null;
    societies: Array<{ _id: string; societyId: string; societyName: string; societySlug: string; role: string; flat: string; status: string }>;
    ownedSocieties: Array<{ _id: string; societyId: string; societyName: string; societySlug: string; role: string; flat: string; status: string }>;
    adminSocieties: Array<{ _id: string; societyId: string; societyName: string; societySlug: string; role: string; flat: string; status: string }>;
    createdAt: Date;
  };

  const columns = [
    { key: "name", header: "User", mobileLabel: "User", render: (row: UserRow) => (
      <div>
        <p className="font-medium text-foreground">{row.name}</p>
        <p className="text-[11px] text-muted-foreground">{row.email}</p>
      </div>
    ) },
    { key: "role", header: "Role", mobileLabel: "Role", render: (row: UserRow) => (
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        row.role === "admin" ? "bg-blue-100 text-blue-800" : "bg-muted text-muted-foreground"
      }`}>
        {row.role}
      </span>
    ) },
    { key: "platformAdmin", header: "Website Admin", mobileLabel: "Website Admin", render: (row: UserRow) => (
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
        row.platformAdmin ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"
      }`}>
        {row.platformAdmin ? <UserCheck className="h-3 w-3 mr-1" /> : <UserX className="h-3 w-3 mr-1" />}
        {row.platformAdmin ? "Yes" : "No"}
      </span>
    ) },
    { key: "activeSociety", header: "Active Society", mobileLabel: "Active Society", render: (row: UserRow) => row.activeSociety ? (
      <Link href={`/main-admin/societies/${row.activeSociety._id}`} className="font-medium text-foreground hover:underline">
        {row.activeSociety.name} ({row.activeSociety.role})
      </Link>
    ) : "—", hidden: true, breakpoint: "md" as const },
    { key: "societies", header: "Societies", mobileLabel: "Societies", render: (row: UserRow) => (
      <div className="flex flex-wrap gap-1">
        {row.societies.slice(0, 3).map((s) => (
          <span key={s.societyId} className="px-2 py-0.5 rounded bg-muted/50 text-[10px] font-medium">
            {s.societyName} ({s.role})
          </span>
        ))}
        {row.societies.length > 3 && <span className="px-2 py-0.5 rounded bg-muted/50 text-[10px] text-muted-foreground">+{row.societies.length - 3} more</span>}
      </div>
    ), hidden: true, breakpoint: "lg" as const },
    { key: "createdAt", header: "Joined", mobileLabel: "Joined", render: (row: UserRow) => formatDate(row.createdAt) },
    { key: "actions", header: "Actions", mobileLabel: "Actions", className: "text-right", render: (row: UserRow) => (
      <div className="flex items-center justify-end gap-1.5">
        <Link
          href={`/main-admin/users/${row._id}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
        >
          View <ChevronRight className="h-3.5 w-3.5" />
        </Link>
        {!row.platformAdmin && (
          <button
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Grant platform admin"
          >
            <Shield className="h-3.5 w-3.5" />
          </button>
        )}
        {row.platformAdmin && (
          <button
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-destructive/20 bg-card text-destructive transition-colors hover:bg-destructive/10"
            title="Revoke platform admin"
          >
            <Shield className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    ) },
  ];

  const prevPage = page > 1 ? page - 1 : 1;
  const nextPage = page < totalPages ? page + 1 : totalPages;
  const baseParams = `search=${search}&role=${filterRole}&platformAdmin=${filterPlatformAdmin}`;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Global user management"
        title="Users"
        description="Manage all platform users and their society memberships."
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Users" value={stats.total} icon={<Users className="h-5 w-5 text-primary" />} />
        <StatCard label="Website Admins" value={stats.platformAdmins} detail="Global access" icon={<Shield className="h-5 w-5 text-emerald-500" />} />
        <StatCard label="Admins" value={stats.admins} detail="User.role = admin" icon={<Users className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Residents" value={stats.residents} detail="User.role = resident" icon={<Users className="h-5 w-5 text-muted-foreground" />} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <FilterBar
          searchPlaceholder="Search by name or email..."
          searchValue={search}
          filters={[
            { key: "role", label: "Role", options: [
              { value: "", label: "All" },
              { value: "admin", label: "Admin" },
              { value: "resident", label: "Resident" },
            ], value: filterRole },
            { key: "platformAdmin", label: "Website Admin", options: [
              { value: "", label: "All" },
              { value: "true", label: "Yes" },
              { value: "false", label: "No" },
            ], value: filterPlatformAdmin },
          ]}
        />

        <Suspense fallback={<div className="p-5 space-y-3"><div className="h-12 animate-pulse rounded-lg bg-muted/70" /><div className="h-12 animate-pulse rounded-lg bg-muted/70" /></div>}>
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(row) => row._id}
            emptyMessage="No users found"
            emptyIcon={<Users className="h-8 w-8" />}
          />
        </Suspense>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total} users
            </p>
            <div className="flex items-center gap-2">
              <Link href={`?page=${prevPage}&${baseParams}`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50">Previous</Link>
              <Link href={`?page=${nextPage}&${baseParams}`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50">Next</Link>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}