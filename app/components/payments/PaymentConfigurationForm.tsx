"use client";

import { useEffect, useState } from "react";
import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch, ApiError } from "@/app/lib/api";

type Configuration = { upiId: string; accountHolderName: string; paymentInstructions?: string; status?: string };
const INPUT = "h-10 w-full rounded-[10px] border border-input bg-card px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";

export default function PaymentConfigurationForm() {
  const [config, setConfig] = useState<Configuration | null>(null);
  const [upiId, setUpiId] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ paymentConfig: Configuration | null }>("/admin/payment-config").then((data) => {
      if (cancelled || !data.paymentConfig) return;
      setConfig(data.paymentConfig); setUpiId(data.paymentConfig.upiId); setAccountHolderName(data.paymentConfig.accountHolderName); setInstructions(data.paymentConfig.paymentInstructions ?? "");
    }).catch((caught) => { if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load payment settings."); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const data = await apiFetch<{ paymentConfig: Configuration }>("/admin/payment-config", { method: "POST", body: { upiId, accountHolderName, paymentInstructions: instructions } });
      setConfig(data.paymentConfig); setNotice("UPI details submitted. Main Admin approval is required before residents can use UPI.");
    } catch (caught) { setError(caught instanceof ApiError ? caught.message : "Could not submit UPI details."); } finally { setSaving(false); }
  }

  return <AppShell><div className="w-full space-y-5 lg:space-y-6"><PageHeader eyebrow="Society finance" title="Payment settings" description="Submit the society UPI account for Main Admin approval. Residents only see approved details." />{error && <div className="rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">{error}</div>}{notice && <div className="rounded-xl border border-emerald/20 bg-emerald/[0.07] px-4 py-3 text-sm text-emerald">{notice}</div>}<section className="max-w-2xl rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6"><div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-medium text-foreground">Society UPI account</h2><p className="mt-0.5 text-xs text-muted-foreground">Use an account controlled by the society and verify the details before submitting.</p></div>{config?.status ? <StatusBadge variant={config.status === "approved" ? "success" : "warning"} size="sm">{config.status}</StatusBadge> : null}</div>{loading ? <div className="mt-5 space-y-3"><div className="h-10 animate-pulse rounded-lg bg-muted/70" /><div className="h-10 animate-pulse rounded-lg bg-muted/70" /></div> : <form onSubmit={submit} className="mt-5 space-y-4"><label className="block text-xs font-medium text-foreground">UPI ID<input className={`${INPUT} mt-1.5`} value={upiId} onChange={(event) => setUpiId(event.target.value)} placeholder="society@upi" required /></label><label className="block text-xs font-medium text-foreground">Account holder name<input className={`${INPUT} mt-1.5`} value={accountHolderName} onChange={(event) => setAccountHolderName(event.target.value)} placeholder="Society account holder" required /></label><label className="block text-xs font-medium text-foreground">Resident instructions<span className="mt-1.5 block"><textarea className="min-h-24 w-full rounded-[10px] border border-input bg-card px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Add payment reference instructions or office notes." maxLength={2000} /></span></label><button type="submit" disabled={saving} className="inline-flex h-10 items-center justify-center rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">{saving ? "Submitting..." : "Submit for Main Admin approval"}</button></form>}</section></div></AppShell>;
}
