"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, DoorOpen, LogIn, LogOut, RefreshCw, X } from "lucide-react";

import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import LoadingSkeleton from "@/app/components/ui/LoadingSkeleton";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";
import { formatDateTime } from "@/app/lib/types";

type Flat = { _id: string; number: string; bhkType: string; building: string; wing: string };
type RequestRow = { _id: string; visitorName: string; visitorPhone: string; deliveryCompany: string; deliveryCategory: string; purpose: string; vehicleNumber: string; status: string; requestedAt: string; actualEntryAt?: string | null; exitAt?: string | null; flatId: Flat | string; residentUserId?: { name: string } | string; };

const input = "h-10 w-full rounded-[10px] border border-input bg-card px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";
const button = "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-border bg-card px-3.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";

const variant = (status: string) => status === "approved" || status === "entry_completed" ? "success" as const : status === "rejected" || status === "cancelled" ? "danger" as const : status === "exit_completed" ? "info" as const : "warning" as const;

export default function SecurityVisitorsPage() {
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [flats, setFlats] = useState<Flat[]>([]);
  const [flatId, setFlatId] = useState("");
  const [visitorName, setVisitorName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [deliveryCompany, setDeliveryCompany] = useState("");
  const [purpose, setPurpose] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const data = await apiFetch<{ requests: RequestRow[] }>("/security/visitors");
      setRows(data.requests ?? []);
      try { const flatsData = await apiFetch<{ flats: Flat[] }>("/security/flats"); setFlats(flatsData.flats ?? []); } catch { setFlats([]); }
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load visitor requests."); }
    finally { setLoading(false); }
  }
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, []);

  async function createRequest(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { await apiFetch("/security/visitors", { method: "POST", body: { flatId, visitorName, visitorPhone, deliveryCompany, deliveryCategory: deliveryCompany.trim() ? "delivery" : "visitor", purpose } }); setNotice(`${deliveryCompany.trim() ? "Delivery" : "Visitor"} approval request sent to the resident.`); setFlatId(""); setVisitorName(""); setVisitorPhone(""); setDeliveryCompany(""); setPurpose(""); await load(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not create request."); }
    finally { setBusy(false); }
  }
  async function act(id: string, action: string) {
    setBusy(true); setError(""); setNotice("");
    try { await apiFetch(`/security/visitors/${id}`, { method: "PATCH", body: { action } }); setNotice(`Visitor ${action.replace("_", " ")} recorded.`); await load(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not update visitor request."); }
    finally { setBusy(false); }
  }

  return <AppShell><div className="mx-auto w-full max-w-[1180px] space-y-6"><PageHeader eyebrow="Society security" title="Gate & visitors" description="Residents approve entry requests, while Watchmen record arrivals and exits." action={<button type="button" className={secondary} onClick={() => void load()}><RefreshCw className="h-3.5 w-3.5" />Refresh</button>} />{error && <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">{error}</div>}{notice && <div role="status" className="rounded-xl border border-emerald/20 bg-emerald/[0.07] px-4 py-3 text-sm text-emerald">{notice}</div>}{loading ? <LoadingSkeleton count={6} /> : <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]"><section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card"><div className="mb-4 flex items-center gap-2"><DoorOpen className="h-4 w-4 text-primary" /><div><h2 className="text-sm font-semibold">Visitor requests</h2><p className="mt-1 text-xs text-muted-foreground">Requests are scoped to the active society and flat membership.</p></div></div><div className="space-y-2">{rows.length === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No visitor requests yet.</p> : rows.map((row) => { const flat = typeof row.flatId === "object" ? row.flatId : null; return <div key={row._id} className="rounded-xl border border-border/70 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-semibold">{row.visitorName}</p><p className="mt-1 text-xs text-muted-foreground">{row.deliveryCompany || row.deliveryCategory || "Visitor"} · Flat {flat?.number || "assigned flat"}</p></div><StatusBadge variant={variant(row.status)} size="sm">{row.status.replaceAll("_", " ")}</StatusBadge></div><div className="mt-3 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2"><span>Requested {formatDateTime(row.requestedAt)}</span>{row.purpose && <span>Purpose: {row.purpose}</span>}</div>{row.status === "awaiting_resident" && <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={() => void act(row._id, "approve")}><Check className="h-3.5 w-3.5" />Approve</button><button type="button" className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-destructive px-3.5 text-xs font-medium text-destructive-foreground disabled:opacity-50" disabled={busy} onClick={() => void act(row._id, "reject")}><X className="h-3.5 w-3.5" />Reject</button></div>}{row.status === "approved" && <button type="button" className={`${button} mt-3`} disabled={busy} onClick={() => void act(row._id, "entry")}><LogIn className="h-3.5 w-3.5" />Confirm entry</button>}{row.status === "entry_completed" && <button type="button" className={`${secondary} mt-3`} disabled={busy} onClick={() => void act(row._id, "exit")}><LogOut className="h-3.5 w-3.5" />Record exit</button>}</div>; })}</div></section>{flats.length > 0 && <form onSubmit={createRequest} className="rounded-2xl border border-border/80 bg-card p-5 shadow-card"><h2 className="text-sm font-semibold">Log visitor at gate</h2><p className="mt-1 text-xs text-muted-foreground">Available to Watchmen. The resident must approve before entry.</p><div className="mt-4 space-y-3"><label className="block text-xs font-medium">Flat<select className={`${input} mt-1`} value={flatId} onChange={(e) => setFlatId(e.target.value)} required><option value="">Select flat</option>{flats.map((flat) => <option key={flat._id} value={flat._id}>{flat.building} · {flat.wing} · {flat.number}</option>)}</select></label><label className="block text-xs font-medium">Visitor name<input className={`${input} mt-1`} value={visitorName} onChange={(e) => setVisitorName(e.target.value)} required /></label><label className="block text-xs font-medium">Phone<input className={`${input} mt-1`} value={visitorPhone} onChange={(e) => setVisitorPhone(e.target.value)} /></label><label className="block text-xs font-medium">Delivery company<input className={`${input} mt-1`} value={deliveryCompany} onChange={(e) => setDeliveryCompany(e.target.value)} placeholder="Optional" /></label><label className="block text-xs font-medium">Purpose<input className={`${input} mt-1`} value={purpose} onChange={(e) => setPurpose(e.target.value)} /></label><button type="submit" className={`${button} w-full`} disabled={busy}><DoorOpen className="h-3.5 w-3.5" />Send approval request</button></div></form>}</div>}</div></AppShell>;
}
