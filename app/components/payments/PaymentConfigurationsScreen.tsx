"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, X } from "lucide-react";

import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch, ApiError } from "@/app/lib/api";

type Configuration = {
  _id: string;
  societyName: string;
  upiId: string;
  accountHolderName: string;
  status: string;
  paymentInstructions?: string;
  submittedBy?: { name?: string; email?: string };
  createdAt: string;
};

export default function PaymentConfigurationsScreen() {
  const [configurations, setConfigurations] = useState<Configuration[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const data = await apiFetch<{ configurations: Configuration[] }>("/platform/payment-config");
    setConfigurations(data.configurations ?? []);
  }, []);

  useEffect(() => {
    Promise.resolve().then(load).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load UPI configurations.")).finally(() => setLoading(false));
  }, [load]);

  async function review(id: string, action: "approve" | "reject") {
    setBusyId(id); setError(""); setNotice("");
    try {
      const reason = action === "reject" ? window.prompt("Reason for rejecting this account:", "") ?? "" : "";
      if (action === "reject" && reason.trim().length < 10) { setError("A detailed rejection reason is required."); return; }
      await apiFetch(`/platform/payment-config/${id}/approve`, { method: "POST", body: { action, reason } });
      setNotice(action === "approve" ? "UPI account approved. Residents can now submit UPI requests." : "UPI account rejected.");
      await load();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not update the UPI configuration.");
    } finally { setBusyId(""); }
  }

  return <div className="w-full space-y-5 lg:space-y-6"><PageHeader eyebrow="Platform finance" title="UPI account approvals" description="Approve the society payment account before residents can use UPI payment requests." />{error && <div className="rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">{error}</div>}{notice && <div className="rounded-xl border border-emerald/20 bg-emerald/[0.07] px-4 py-3 text-sm text-emerald">{notice}</div>}<section className="rounded-2xl border border-border/80 bg-card shadow-card"><div className="border-b border-border/70 px-5 py-4"><h2 className="text-sm font-medium text-foreground">Submitted society accounts</h2><p className="mt-0.5 text-xs text-muted-foreground">Only approved configurations are returned to residents.</p></div>{loading ? <div className="space-y-2 p-5">{[1, 2, 3].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl bg-muted/70" />)}</div> : configurations.length === 0 ? <p className="px-5 py-14 text-center text-sm text-muted-foreground">No UPI configurations have been submitted.</p> : <div className="divide-y divide-border/60">{configurations.map((configuration) => <div key={configuration._id} className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"><div><div className="flex flex-wrap items-center gap-2"><p className="text-[13px] font-medium text-foreground">{configuration.societyName}</p><StatusBadge variant={configuration.status === "approved" ? "success" : configuration.status === "rejected" ? "danger" : "warning"} size="sm">{configuration.status}</StatusBadge></div><p className="mt-1 text-xs text-muted-foreground">{configuration.upiId} · {configuration.accountHolderName}</p>{configuration.submittedBy?.email ? <p className="mt-1 text-[11px] text-muted-foreground">Submitted by {configuration.submittedBy.email}</p> : null}</div>{["pending", "under_review"].includes(configuration.status) ? <div className="flex gap-2"><button type="button" onClick={() => review(configuration._id, "reject")} disabled={busyId === configuration._id} className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-border px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"><X className="h-3.5 w-3.5" />Reject</button><button type="button" onClick={() => review(configuration._id, "approve")} disabled={busyId === configuration._id} className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"><Check className="h-3.5 w-3.5" />Approve</button></div> : null}</div>)}</div>}</section></div>;
}
