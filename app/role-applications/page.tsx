"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  Send,
  ShieldCheck,
  UsersRound,
  X,
} from "lucide-react";

import AppShell from "@/app/components/layout/AppShell";
import BackButton from "@/app/components/ui/BackButton";
import EmptyState from "@/app/components/ui/EmptyState";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";
import { getCachedProfile } from "@/app/lib/profileCache";
import type { Profile } from "@/app/lib/types";
import type { RoleApplicationCatalogItem } from "@/app/lib/roleApplicationCatalog";

type AvailableRole = RoleApplicationCatalogItem & { open: boolean; pending: boolean };

type Application = {
  _id: string;
  requestedRole: string;
  reason: string;
  status: string;
  society?: { _id: string; name: string };
  createdAt?: string;
  reviewedAt?: string | null;
  reviewReason?: string;
};

type RoleOptionsResponse = {
  society: { _id: string; name: string };
  currentRole: string;
  roles: AvailableRole[];
};

const statusVariant = (status: string) => {
  if (status === "approved") return "success" as const;
  if (status === "rejected" || status === "cancelled" || status === "revoked") return "danger" as const;
  return "warning" as const;
};

const formatRole = (role: string) => role.replaceAll("_", " ");

export default function RoleApplicationsPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [society, setSociety] = useState<RoleOptionsResponse["society"] | null>(null);
  const [currentRole, setCurrentRole] = useState("");
  const [roles, setRoles] = useState<AvailableRole[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [selectedRole, setSelectedRole] = useState<AvailableRole | null>(null);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [mine, available] = await Promise.all([
        apiFetch<{ applications: Application[] }>("/societies/role-applications?mine=1"),
        apiFetch<RoleOptionsResponse>("/societies/role-applications?options=1"),
      ]);
      setApplications(mine.applications ?? []);
      setSociety(available.society);
      setCurrentRole(available.currentRole);
      setRoles(available.roles ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load role applications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void getCachedProfile().then(setProfile);
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function submitApplication() {
    if (!selectedRole) return;
    setSubmitting(true);
    setError("");
    try {
      await apiFetch("/societies/role-applications", {
        method: "POST",
        body: { requestedRole: selectedRole.role, reason: reason.trim() },
      });
      setSelectedRole(null);
      setReason("");
      setNotice(`${selectedRole.label} application submitted for admin approval.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not submit the application.");
    } finally {
      setSubmitting(false);
    }
  }

  const openRoles = roles.filter((role) => role.open);
  const hasSociety = Boolean(society ?? profile?.activeSociety);

  return (
    <AppShell>
      <div className="w-full space-y-6">
        <PageHeader
          eyebrow="Society access"
          title="Apply for a role"
          description="Request an open society responsibility. An authorised society administrator must approve it before your permissions change."
          action={
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Clock3 className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              Refresh
            </button>
          }
        />
        <BackButton href="/dashboard" label="Back to dashboard" />

        {notice && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

        {!loading && !hasSociety ? (
          <EmptyState
            icon={<Building2 className="h-5 w-5" />}
            title="Join a society first"
            description="Select an active society or join one with its invite code before requesting a society role."
            action={
              <a href="/societies" className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90">
                Open societies <ChevronRight className="h-3.5 w-3.5" />
              </a>
            }
          />
        ) : (
          <>
            <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
              <div className="flex flex-col gap-3 border-b border-border/70 pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><BriefcaseBusiness className="h-5 w-5" /></span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-foreground">Open roles in {society?.name ?? profile?.activeSociety?.name}</h2>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Choose a role to review its responsibilities and required access before submitting.</p>
                  </div>
                </div>
                <StatusBadge variant="info">Current role: {formatRole(currentRole || profile?.activeSociety?.role || "resident")}</StatusBadge>
              </div>

              {loading ? (
                <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="Loading roles" aria-busy="true">
                  {[1, 2, 3, 4, 5, 6].map((item) => <div key={item} className="h-56 animate-pulse rounded-xl bg-muted/70" />)}
                </div>
              ) : openRoles.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-border p-8 text-center">
                  <ShieldCheck className="mx-auto h-7 w-7 text-muted-foreground" />
                  <p className="mt-3 text-sm font-medium text-foreground">No roles are open right now</p>
                  <p className="mt-1 text-xs text-muted-foreground">Occupied roles and applications already waiting for review are hidden automatically.</p>
                </div>
              ) : (
                <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {openRoles.map((role) => (
                    <article key={role.role} className="flex min-w-0 flex-col rounded-xl border border-border/80 bg-background/40 p-4 transition-colors hover:border-primary/40 hover:bg-primary/[0.03]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-primary"><UsersRound className="h-4 w-4" /></span>
                          <h3 className="truncate text-sm font-semibold text-foreground">{role.label}</h3>
                        </div>
                        <StatusBadge variant="success" size="sm">Open</StatusBadge>
                      </div>
                      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{role.description}</p>
                      <div className="mt-4 space-y-3 text-[11px]">
                        <div><p className="font-semibold uppercase tracking-wide text-muted-foreground">Responsibilities</p><ul className="mt-1.5 space-y-1 text-foreground/80">{role.responsibilities.map((item) => <li key={item} className="flex gap-1.5"><span className="text-primary">•</span><span>{item}</span></li>)}</ul></div>
                        <div><p className="font-semibold uppercase tracking-wide text-muted-foreground">Required permissions</p><div className="mt-1.5 flex flex-wrap gap-1.5">{role.permissions.map((item) => <span key={item} className="rounded-full bg-muted px-2 py-1 text-muted-foreground">{item}</span>)}</div></div>
                      </div>
                      <button type="button" onClick={() => { setSelectedRole(role); setReason(""); setError(""); }} className="mt-5 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90">
                        Apply for {role.label} <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
              <div className="border-b border-border/70 px-5 py-4 sm:px-6">
                <div className="flex items-center gap-2"><FileText className="h-4 w-4 text-primary" /><h2 className="text-sm font-semibold text-foreground">My applications</h2></div>
                <p className="mt-1 text-xs text-muted-foreground">Track requests submitted across your societies and see the administrator’s decision.</p>
              </div>
              {loading ? <div className="space-y-2 p-5">{[1, 2, 3].map((item) => <div key={item} className="h-14 animate-pulse rounded-xl bg-muted/70" />)}</div> : applications.length === 0 ? <div className="p-10 text-center"><FileText className="mx-auto h-7 w-7 text-muted-foreground" /><p className="mt-3 text-sm font-medium text-foreground">No applications yet</p><p className="mt-1 text-xs text-muted-foreground">Your submitted role requests will appear here.</p></div> : <div className="divide-y divide-border/70">{applications.map((application) => <div key={application._id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:px-6"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold capitalize text-foreground">{formatRole(application.requestedRole)}</p><StatusBadge variant={statusVariant(application.status)}>{application.status.replaceAll("_", " ")}</StatusBadge></div><p className="mt-1 text-xs text-muted-foreground">{application.society?.name ?? "Society"} · Submitted {application.createdAt ? new Date(application.createdAt).toLocaleString() : ""}</p>{application.reason && <p className="mt-2 text-xs leading-relaxed text-foreground/80">{application.reason}</p>}{application.reviewReason && <p className="mt-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">Admin note: {application.reviewReason}</p>}</div><span className="shrink-0 text-[11px] text-muted-foreground">{application.reviewedAt ? `Reviewed ${new Date(application.reviewedAt).toLocaleDateString()}` : "Awaiting review"}</span></div>)}</div>}
            </section>
          </>
        )}

        {selectedRole && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-sm" role="presentation" onMouseDown={() => !submitting && setSelectedRole(null)}>
            <div role="dialog" aria-modal="true" aria-labelledby="role-application-title" className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6" onMouseDown={(event) => event.stopPropagation()}>
              <div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">Confirm application</p><h2 id="role-application-title" className="mt-1 text-lg font-semibold text-foreground">Apply for {selectedRole.label}</h2></div><button type="button" onClick={() => setSelectedRole(null)} disabled={submitting} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close"><X className="h-4 w-4" /></button></div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Your request will be sent to an authorised administrator of {society?.name}. Your access will not change until it is approved.</p>
              <label className="mt-5 block"><span className="mb-1.5 block text-xs font-medium text-foreground">Reason <span className="font-normal text-muted-foreground">(optional)</span></span><textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={2000} rows={5} placeholder="Tell the administrator why you would like this responsibility..." className="min-h-28 w-full resize-y rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15" /><span className="mt-1 block text-right text-[10px] text-muted-foreground">{reason.length}/2000</span></label>
              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setSelectedRole(null)} disabled={submitting} className="inline-flex h-10 items-center justify-center rounded-lg border border-border px-4 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50">Cancel</button><button type="button" onClick={() => void submitApplication()} disabled={submitting} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"><Send className="h-3.5 w-3.5" />{submitting ? "Submitting..." : "Submit application"}</button></div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
