import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Users, Mail, Phone, MapPin, Building2, Shield, Key, Calendar, ChevronRight } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";

async function getUserDetail(userId: string) {
  const { default: User } = await import("@/app/models/User");
  const { default: Membership } = await import("@/app/models/Membership");
  const { default: Society } = await import("@/app/models/Society");
  const { default: Bill } = await import("@/app/models/Bill");
  const { default: Payment } = await import("@/app/models/Payment");
  const { default: AuditLog } = await import("@/app/models/AuditLog");

  const user = await User.findById(userId)
    .select("name email phone address role platformAdmin activeSocietyId createdAt updatedAt")
    .lean();

  if (!user) return null;

  const memberships = await Membership.find({ userId })
    .populate("societyId", "name slug monthlyMaintenance address")
    .lean();

  const societyIds = memberships.map(m => String(m.societyId));
  const societies = await Society.find({ _id: { $in: societyIds } }).select("_id name slug").lean();
  const societyMap = new Map(societies.map(s => [String(s._id), { name: s.name, slug: s.slug }]));

  const activeSociety = user.activeSocietyId ? societyMap.get(String(user.activeSocietyId)) : null;

  const [billsCount, paymentsCount, auditCount] = await Promise.all([
    Bill.countDocuments({ userId }),
    Payment.countDocuments({ userId, status: "success" }),
    AuditLog.countDocuments({ actorId: userId }),
  ]);

  return {
    user: {
      ...user,
      _id: String(user._id),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
    activeSociety: activeSociety ? { _id: String(user.activeSocietyId), name: activeSociety.name, slug: activeSociety.slug } : null,
    memberships: memberships.map(m => ({
      _id: String(m._id),
      societyId: String(m.societyId),
      societyName: societyMap.get(String(m.societyId))?.name || "Unknown",
      societySlug: societyMap.get(String(m.societyId))?.slug || "unknown",
      role: m.role,
      flat: m.flat ?? "",
      status: m.status ?? "active",
      createdAt: m.createdAt,
    })),
    stats: {
      billsCount,
      paymentsCount,
      auditCount,
      societyCount: memberships.length,
      ownedSocieties: memberships.filter(m => m.role === "owner").length,
      adminSocieties: memberships.filter(m => m.role === "admin").length,
    },
  };
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: `User ${id} | Platform Admin` };
}

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdminOrRedirect();

  const { id } = await params;
  const detail = await getUserDetail(id);

  if (!detail) {
    notFound();
  }

  const { user, activeSociety, memberships, stats } = detail;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow={user.platformAdmin ? "Platform Administrator" : "Platform User"}
        title={user.name}
        description={user.email}
        action={
          <div className="flex items-center gap-2">
            {user.platformAdmin ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
                <Shield className="h-3 w-3" />
                Platform Admin
              </span>
            ) : (
              <button className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90">
                <Shield className="h-3.5 w-3.5" />
                Grant Platform Admin
              </button>
            )}
          </div>
        }
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <StatCard label="Societies" value={stats.societyCount} icon={<Building2 className="h-5 w-5 text-primary" />} />
        <StatCard label="Owned" value={stats.ownedSocieties} detail="Society owner" icon={<Key className="h-5 w-5 text-amber-500" />} />
        <StatCard label="Admin" value={stats.adminSocieties} detail="Society admin" icon={<Shield className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Bills" value={stats.billsCount} icon={<Calendar className="h-5 w-5 text-amber-500" />} />
        <StatCard label="Payments" value={stats.paymentsCount} icon={<ChevronRight className="h-5 w-5 text-emerald-500" />} />
        <StatCard label="Audit Events" value={stats.auditCount} icon={<Calendar className="h-5 w-5 text-muted-foreground" />} />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-2">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Profile</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Account information and contact details</p>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Name</p>
                <p className="mt-1 font-medium text-foreground">{user.name}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Email</p>
                <p className="mt-1 font-medium text-foreground">{user.email}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Phone</p>
                <p className="mt-1 font-medium text-foreground">{user.phone}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Address</p>
                <p className="mt-1 font-medium text-foreground">{user.address || "—"}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Global Role</p>
                <p className="mt-1 font-medium text-foreground capitalize">{user.role}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Platform Admin</p>
                <p className="mt-1 font-medium text-foreground">{user.platformAdmin ? "Yes" : "No"}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Active Society</p>
                <p className="mt-1 font-medium text-foreground">{activeSociety ? `${activeSociety.name} (${activeSociety.slug})` : "None"}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Account Created</p>
                <p className="mt-1 font-medium text-foreground">{formatDate(user.createdAt)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Last Updated</p>
                <p className="mt-1 font-medium text-foreground">{formatDate(user.updatedAt)}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Society Memberships</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{memberships.length} memberships</p>
          </div>
          <div className="divide-y divide-border/60">
            {memberships.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <Users className="mx-auto h-8 w-8 text-muted-foreground/60" />
                <p className="mt-3 text-sm font-medium text-foreground">No society memberships</p>
                <p className="mt-1 text-xs text-muted-foreground">This user has not joined any societies yet.</p>
              </div>
            ) : (
              memberships.map((m) => (
                <div key={m._id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-medium text-foreground">{m.societyName}</p>
                      <p className="text-[11px] text-muted-foreground">{m.societySlug} • Flat: {m.flat || "—"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      m.role === "owner" ? "bg-amber-100 text-amber-800" :
                      m.role === "admin" ? "bg-blue-100 text-blue-800" :
                      "bg-muted text-muted-foreground"
                    }`}>
                      {m.role}
                    </span>
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      m.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                    }`}>
                      {m.status}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}