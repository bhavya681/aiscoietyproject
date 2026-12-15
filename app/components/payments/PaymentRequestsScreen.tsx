"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Clock3, X } from "lucide-react";

import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch, ApiError } from "@/app/lib/api";
import { formatINRFromPaise } from "@/app/lib/money";

type PaymentRequest = {
  _id: string;
  amountPaise: number;
  paymentMethod: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  reference?: string;
  chequeNumber?: string;
  bank?: string;
  chequeDate?: string;
  reviewNote?: string;
  createdAt: string;
  userId?: { name?: string; email?: string } | string;
  societyId?: { name?: string; slug?: string } | string;
};

export default function PaymentRequestsScreen({ platform = false }: { platform?: boolean }) {
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [canReview, setCanReview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const data = await apiFetch<{ requests: PaymentRequest[]; canReview: boolean }>(platform ? "/platform/payment-requests?status=pending" : "/maintenance/payment-requests?status=pending");
    setRequests(data.requests ?? []);
    setCanReview(Boolean(data.canReview));
  }, [platform]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(load).catch((caught) => { if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load payment requests."); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [load]);

  async function review(id: string, action: "approve" | "reject") {
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      const note = action === "reject" ? window.prompt("Reason for rejecting this payment request:", "") ?? "" : "";
      if (action === "reject" && note.trim().length < 3) {
        setError("A short rejection reason is required.");
        return;
      }
      await apiFetch(`/maintenance/payment-requests/${id}`, { method: "PATCH", body: { action, note } });
      setNotice(action === "approve" ? "Payment approved and bill updated." : "Payment request rejected.");
      await load();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "The payment request could not be updated.");
    } finally {
      setBusyId("");
    }
  }

  const content = (
      <div className="w-full space-y-5 lg:space-y-6">
        <PageHeader eyebrow={platform ? "Platform finance" : "Society finance"} title="Payment approvals" description={platform ? "Review manual payment requests across societies." : "Approve or reject resident cash, cheque and UPI payment requests."} />
        {error && <div className="rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald/20 bg-emerald/[0.07] px-4 py-3 text-sm text-emerald">{notice}</div>}
        <section className="rounded-2xl border border-border/80 bg-card shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
            <div><h2 className="text-sm font-medium text-foreground">Pending requests</h2><p className="mt-0.5 text-xs text-muted-foreground">The bill remains outstanding until approval is completed.</p></div>
            <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">{requests.length} pending</span>
          </div>
          {loading ? <div className="space-y-2 p-5">{[1, 2, 3].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl bg-muted/70" />)}</div> : requests.length === 0 ? <div className="px-5 py-14 text-center"><Clock3 className="mx-auto h-7 w-7 text-muted-foreground/50" /><p className="mt-3 text-sm font-medium text-foreground">No pending payment requests</p><p className="mt-1 text-xs text-muted-foreground">New resident requests will appear here.</p></div> : <div className="divide-y divide-border/60">{requests.map((request) => { const resident = typeof request.userId === "object" ? request.userId : null; const society = typeof request.societyId === "object" ? request.societyId : null; return <div key={request._id} className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-[13px] font-medium text-foreground">{resident?.name ?? "Resident"}</p><StatusBadge variant="warning" size="sm">Pending</StatusBadge>{platform && society?.name ? <span className="text-[11px] text-muted-foreground">· {society.name}</span> : null}</div><p className="mt-1 text-xs text-muted-foreground">{formatINRFromPaise(request.amountPaise)} · {request.paymentMethod.replace("_", " ")} · {new Date(request.createdAt).toLocaleString("en-IN")}</p>{request.paymentMethod === "cheque" ? <p className="mt-1 text-[11px] text-muted-foreground">Cheque {request.chequeNumber || ""}{request.bank ? ` · ${request.bank}` : ""}</p> : request.reference ? <p className="mt-1 text-[11px] text-muted-foreground">Reference: {request.reference}</p> : null}</div>{canReview ? <div className="flex shrink-0 gap-2"><button type="button" onClick={() => review(request._id, "reject")} disabled={busyId === request._id} className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-border px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"><X className="h-3.5 w-3.5" />Reject</button><button type="button" onClick={() => review(request._id, "approve")} disabled={busyId === request._id} className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"><Check className="h-3.5 w-3.5" />{busyId === request._id ? "Saving..." : "Approve"}</button></div> : null}</div>; })}</div>}
        </section>
      </div>
  );

  return platform ? content : <AppShell>{content}</AppShell>;
}
