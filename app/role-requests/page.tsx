"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ClipboardList, Eye, RefreshCw, X } from "lucide-react";

import AppShell from "@/app/components/layout/AppShell";
import BackButton from "@/app/components/ui/BackButton";
import EmptyState from "@/app/components/ui/EmptyState";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";
import { roleApplicationLabel } from "@/app/lib/roleApplicationCatalog";

type Application = {
  _id: string;
  requestedRole: string;
  reason: string;
  status: string;
  contact?: string;
  applicant?: { _id: string; name: string; email: string; phone?: string };
  createdAt?: string;
  reviewedAt?: string | null;
  reviewReason?: string;
  details?: Record<string, unknown>;
};

const statusVariant = (status: string) => {
  if (status === "approved") return "success" as const;
  if (status === "rejected" || status === "revoked") return "danger" as const;
  return "warning" as const;
};

export default function RoleRequestsPage() {
  const [rows, setRows] = useState<Application[]>([]);
  const [status, setStatus] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [selected, setSelected] = useState<Application | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch<{ applications: Application[] }>(`/societies/role-applications?status=${status}`);
      setRows(data.applications ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load role requests.");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function review(application: Application, action: "approve" | "reject") {
    const applicantName = application.applicant?.name ?? "this applicant";
    const confirmed = window.confirm(
      action === "approve"
        ? `Approve ${roleApplicationLabel(application.requestedRole)} for ${applicantName}? Their society permissions will be activated.`
        : `Reject the ${roleApplicationLabel(application.requestedRole)} request from ${applicantName}?`,
    );
    if (!confirmed) return;
    const reason = action === "reject" ? window.prompt("Reason for rejection (optional)") ?? "" : "";
    setBusy(application._id);
    setError("");
    setNotice("");
    try {
      await apiFetch(`/societies/role-applications/${application._id}`, { method: "PATCH", body: { action, reason } });
      setNotice(`Application ${action === "approve" ? "approved" : "rejected"}.`);
      setSelected(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update the application.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <AppShell>
      <div className="w-full space-y-5">
        <PageHeader
          eyebrow="Society administration"
          title="Role requests"
          description="Review resident applications and approve only the responsibilities your society is ready to assign."
          action={<button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-muted"><RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />Refresh</button>}
        />
        <BackButton href="/admin" label="Back to society workspace" />
        {error && <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{notice}</div>}

        <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1">
          {["pending", "approved", "rejected", "revoked"].map((item) => <button key={item} type="button" onClick={() => setStatus(item)} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-medium capitalize transition-colors ${status === item ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{item}</button>)}
        </div>

        <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
          {loading ? <div className="space-y-2 p-5">{[1, 2, 3].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-muted/70" />)}</div> : rows.length === 0 ? <EmptyState icon={<ClipboardList className="h-5 w-5" />} title={`No ${status} role requests`} description="New applications will appear here when residents submit them." /> : <div className="divide-y divide-border/70">{rows.map((row) => <div key={row._id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-foreground">{row.applicant?.name ?? "Applicant"}</p><StatusBadge variant={statusVariant(row.status)}>{row.status.replaceAll("_", " ")}</StatusBadge><span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary">{roleApplicationLabel(row.requestedRole)}</span></div><p className="mt-1 break-all text-xs text-muted-foreground">{row.applicant?.email ?? ""} · User ID: {row.applicant?._id ?? "-"}</p><p className="mt-2 text-[11px] text-muted-foreground">Applied {row.createdAt ? new Date(row.createdAt).toLocaleString() : ""}</p>{row.reason && <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-foreground/80">{row.reason}</p>}</div><div className="flex shrink-0 flex-wrap gap-2"><button type="button" onClick={() => setSelected(row)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-foreground hover:bg-muted"><Eye className="h-3.5 w-3.5" />Details</button>{(row.status === "pending" || row.status === "under_review") && <><button type="button" disabled={busy === row._id} onClick={() => void review(row, "reject")} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"><X className="h-3.5 w-3.5" />Reject</button><button type="button" disabled={busy === row._id} onClick={() => void review(row, "approve")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"><Check className="h-3.5 w-3.5" />Approve</button></>}</div></div>)}</div>}
        </section>

        {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-sm" role="presentation" onMouseDown={() => setSelected(null)}><div role="dialog" aria-modal="true" aria-labelledby="role-request-detail-title" className="max-h-[min(760px,calc(100dvh-2rem))] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6" onMouseDown={(event) => event.stopPropagation()}><div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">Application details</p><h2 id="role-request-detail-title" className="mt-1 text-lg font-semibold text-foreground">{roleApplicationLabel(selected.requestedRole)} request</h2></div><button type="button" onClick={() => setSelected(null)} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted" aria-label="Close"><X className="h-4 w-4" /></button></div><div className="mt-5 grid gap-3 sm:grid-cols-2"><Detail label="Applicant" value={selected.applicant?.name ?? "-"} /><Detail label="Email" value={selected.applicant?.email ?? "-"} /><Detail label="User ID" value={selected.applicant?._id ?? "-"} breakAll /><Detail label="Contact" value={selected.contact || selected.applicant?.phone || "-"} /><Detail label="Application date" value={selected.createdAt ? new Date(selected.createdAt).toLocaleString() : "-"} /><Detail label="Current status" value={selected.status.replaceAll("_", " ")} /></div><div className="mt-5 rounded-xl bg-muted/50 p-3.5"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Reason for applying</p><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{selected.reason || "No reason provided."}</p></div>{selected.reviewReason && <div className="mt-3 rounded-xl border border-border p-3.5"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Admin note</p><p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{selected.reviewReason}</p></div>}<div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setSelected(null)} className="inline-flex h-10 items-center justify-center rounded-lg border border-border px-4 text-xs font-medium hover:bg-muted">Close</button>{(selected.status === "pending" || selected.status === "under_review") && <><button type="button" disabled={busy === selected._id} onClick={() => void review(selected, "reject")} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border px-4 text-xs font-medium hover:bg-muted disabled:opacity-50"><X className="h-3.5 w-3.5" />Reject</button><button type="button" disabled={busy === selected._id} onClick={() => void review(selected, "approve")} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"><Check className="h-3.5 w-3.5" />Approve</button></>}</div></div></div>}
      </div>
    </AppShell>
  );
}

function Detail({ label, value, breakAll = false }: { label: string; value: string; breakAll?: boolean }) {
  return <div className="min-w-0 rounded-xl border border-border/70 bg-background/40 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p><p className={`mt-1 text-xs text-foreground ${breakAll ? "break-all" : "break-words"}`}>{value}</p></div>;
}
