"use client";

import { useState } from "react";
import {
  Users,
  Building2,
  Shield,
  Key,
  Calendar,
  ChevronRight,
  Edit,
  X,
} from "lucide-react";

import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";

type Membership = {
  _id: string;
  societyId: string;
  societyName: string;
  societySlug: string;
  role: string;
  flat: string;
  status: string;
  createdAt: string;
};

type SocietyOption = {
  _id: string;
  name: string;
  slug: string;
};

type UserDetail = {
  user: {
    _id: string;
    name: string;
    email: string;
    phone: string;
    address: string;
    role: string;
    platformAdmin: boolean;
    activeSocietyId: string | null;
    activeSociety: SocietyOption | null;
    memberships: Membership[];
    createdAt: string;
    updatedAt: string;
  };
  activeSociety: SocietyOption | null;
  memberships: Membership[];
  stats: {
    billsCount: number;
    paymentsCount: number;
    auditCount: number;
    societyCount: number;
    ownedSocieties: number;
    adminSocieties: number;
  };
};

type UserDetailClientProps = {
  initialDetail: UserDetail;
  userId: string;
};

export default function UserDetailClient({ initialDetail, userId }: UserDetailClientProps) {
  const [detail, setDetail] = useState<UserDetail | null>(initialDetail);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<{
    name: string;
    email: string;
    phone: string;
    address: string;
    role: string;
    activeSocietyId: string | null;
  }>({
    name: initialDetail.user.name,
    email: initialDetail.user.email,
    phone: initialDetail.user.phone,
    address: initialDetail.user.address,
    role: initialDetail.user.role,
    activeSocietyId: initialDetail.user.activeSocietyId,
  });

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch(`/api/platform/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          role: form.role,
          activeSocietyId: form.activeSocietyId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to update user");
      setDetail((d) => {
        if (!d) return d;
        return {
          ...d,
          user: {
            ...d.user,
            name: form.name.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            address: form.address.trim(),
            role: form.role,
            activeSocietyId: form.activeSocietyId || null,
          },
        };
      });
      setEditing(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update user");
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePlatformAdmin() {
    const reason = prompt("Enter a reason for changing website admin status:");
    if (!reason || reason.trim().length < 3) {
      alert("A reason of at least 3 characters is required.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/platform/users/${userId}/platform-admin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platformAdmin: !detail!.user.platformAdmin,
          reason: reason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to update platform admin status");
      setDetail((d) => {
        if (!d) return d;
        return { ...d, user: { ...d.user, platformAdmin: !d.user.platformAdmin } };
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update platform admin status");
    } finally {
      setSaving(false);
    }
  }

  const userDetail = detail!;
  const { user, activeSociety, memberships, stats } = userDetail;

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow={user.platformAdmin ? "Website Administrator" : "Platform User"}
        title={user.name}
        description={user.email}
        action={
          <div className="flex items-center gap-2">
            {user.platformAdmin ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
                <Shield className="h-3 w-3" />
                Website Admin
              </span>
            ) : (
              <button
                onClick={handleTogglePlatformAdmin}
                disabled={saving}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-70"
              >
                {saving ? "Saving..." : (
                  <>
                    <Shield className="h-3.5 w-3.5" />
                    Grant Website Admin
                  </>
                )}
              </button>
            )}
            <button
              onClick={() => setEditing(!editing)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={saving}
              aria-label={editing ? "Cancel edit" : "Edit user"}
            >
              {editing ? <X className="h-4 w-4" /> : <Edit className="h-4 w-4" />}
            </button>
          </div>
        }
      />

      {editing && (
        <section className="rounded-2xl border border-border/80 bg-card shadow-card">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Edit User</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Update profile and account details</p>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Name</p>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Email</p>
                <input
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Phone</p>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Address</p>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Role</p>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="resident">Resident</option>
                  <option value="admin">Society Admin</option>
                </select>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Active Society</p>
                <select
                  value={form.activeSocietyId ?? ""}
                  onChange={(e) =>
                    setForm({ ...form, activeSocietyId: e.target.value || null })
                  }
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="">None</option>
                  {initialDetail.user.memberships.map((m) => (
                    <option key={m.societyId} value={m.societyId}>
                      {m.societyName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  setEditing(false);
                  setForm({
                    name: user.name,
                    email: user.email,
                    phone: user.phone,
                    address: user.address,
                    role: user.role,
                    activeSocietyId: user.activeSocietyId,
                  });
                }}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={saving}
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-primary rounded-md hover:bg-primary/90 disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </section>
      )}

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
                <p className="text-xs font-medium text-muted-foreground">Website Admin</p>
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
