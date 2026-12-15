"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ClipboardList, RefreshCw, X } from "lucide-react";
import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import BackButton from "@/app/components/ui/BackButton";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";

type Application = {
  _id: string; requestedRole: string; applicationType: string; reason: string; status: string;
  applicant?: { name: string; email: string; phone?: string }; createdAt?: string;
  reviewReason?: string; history?: { status: string; note?: string; createdAt?: string }[];
};

export default function RoleApplicationsPage() {
  const [rows, setRows] = useState<Application[]>([]);
  const [status, setStatus] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await apiFetch<{ applications: Application[] }>(`/societies/role-applications?status=${status}`);
      setRows(data.applications ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load applications."); }
    finally { setLoading(false); }
  }, [status]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  async function review(id: string, action: "approve" | "reject") {
    const reason = action === "reject" ? window.prompt("Reason for rejection (optional)") ?? "" : "";
    setBusy(id); setError("");
    try { await apiFetch(`/societies/role-applications/${id}`, { method: "PATCH", body: { action, reason } }); setNotice(`Application ${action}d.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not update application."); }
    finally { setBusy(null); }
  }

  return <AppShell><div className="w-full space-y-5">
    <PageHeader eyebrow="Society administration" title="Role applications" description="Review resident and committee role requests for the active society." action={<button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-3.5 text-xs font-medium hover:bg-muted"><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />Refresh</button>} />
    <BackButton href="/admin" label="Back to society workspace" />
    {error && <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
    {notice && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">{notice}</div>}
    <div className="inline-flex gap-1 rounded-xl border border-border bg-card p-1">{["pending", "approved", "rejected", "revoked"].map((item) => <button key={item} type="button" onClick={() => setStatus(item)} className={`rounded-lg px-3 py-2 text-xs font-medium capitalize ${status === item ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{item}</button>)}</div>
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
    {loading ? <div className="space-y-2 p-5">{[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />)}</div> : rows.length === 0 ? <div className="p-10 text-center"><ClipboardList className="mx-auto h-8 w-8 text-muted-foreground" /><p className="mt-3 text-sm font-medium">No {status} applications</p><p className="mt-1 text-xs text-muted-foreground">New society joining and role requests will appear here.</p></div> : <div className="divide-y divide-border/70">{rows.map((row) => <div key={row._id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-foreground">{row.applicant?.name ?? "Applicant"}</p><StatusBadge variant={row.status === "approved" ? "success" : row.status === "rejected" || row.status === "revoked" ? "danger" : "warning"}>{row.status}</StatusBadge><span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary">{row.requestedRole.replaceAll("_", " ")}</span></div><p className="mt-1 text-xs text-muted-foreground">{row.applicant?.email}{row.applicant?.phone ? ` · ${row.applicant.phone}` : ""}</p>{row.reason && <p className="mt-2 text-xs text-foreground/80">{row.reason}</p>}<p className="mt-2 text-[11px] text-muted-foreground">Submitted {row.createdAt ? new Date(row.createdAt).toLocaleString() : ""}</p></div>{row.status === "pending" || row.status === "under_review" ? <div className="flex shrink-0 gap-2"><button type="button" disabled={busy === row._id} onClick={() => void review(row._id, "reject")} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium hover:bg-muted disabled:opacity-50"><X className="h-3.5 w-3.5" />Reject</button><button type="button" disabled={busy === row._id} onClick={() => void review(row._id, "approve")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"><Check className="h-3.5 w-3.5" />Approve</button></div> : null}</div>)}</div>}
    </section>
  </div></AppShell>;
}
