"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Clock3, LogIn, LogOut, MapPin, Radio, RefreshCw, ShieldCheck } from "lucide-react";

import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import LoadingSkeleton from "@/app/components/ui/LoadingSkeleton";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";
import { formatDateTime } from "@/app/lib/types";

type Duty = { _id: string; status: string; startTime?: string; endTime?: string; shiftName?: string } | null;
type Checkpoint = { _id: string; name: string; area: string; expectedFrequencyMinutes: number };
type Completed = { checkpointId: string; scannedAt: string };
type Position = { latitude: number; longitude: number; accuracy?: number };

const button = "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-border bg-card px-3.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
const input = "h-10 w-full rounded-[10px] border border-input bg-card px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";

function getPosition(): Promise<Position | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 }
    );
  });
}

export default function WatchmanPage() {
  const [duty, setDuty] = useState<Duty>(null);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [completed, setCompleted] = useState<Completed[]>([]);
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastLocation, setLastLocation] = useState<Position | null>(null);

  async function load() {
    setLoading(true); setError("");
    try {
      const [dutyData, checkpointData] = await Promise.all([
        apiFetch<{ duty: Duty }>("/guard/duty/current"),
        apiFetch<{ checkpoints: Checkpoint[]; completed: Completed[] }>("/guard/checkpoints"),
      ]);
      setDuty(dutyData.duty); setCheckpoints(checkpointData.checkpoints ?? []); setCompleted(checkpointData.completed ?? []);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load Watchman dashboard."); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function startDuty() {
    setBusy(true); setError(""); setNotice("");
    try { const position = await getPosition(); const data = await apiFetch<{ duty: Duty }>("/guard/duty/start", { method: "POST", body: position ?? {} }); setDuty(data.duty); setLastLocation(position); setNotice("Duty started. Keep location permission enabled while on duty."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not start duty."); }
    finally { setBusy(false); }
  }

  async function endDuty() {
    setBusy(true); setError(""); setNotice("");
    try { const position = await getPosition(); const data = await apiFetch<{ duty: Duty }>("/guard/duty/end", { method: "POST", body: position ?? {} }); setDuty(data.duty); setLastLocation(position); setNotice("Duty ended. Tracking has stopped."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not end duty."); }
    finally { setBusy(false); }
  }

  async function syncLocation() {
    if (!duty?._id) return;
    setBusy(true); setError(""); setNotice("");
    try { const position = await getPosition(); if (!position) throw new Error("Location permission is unavailable."); await apiFetch("/guard/location", { method: "POST", body: { dutyId: duty._id, ...position, recordedAt: new Date().toISOString(), idempotencyKey: `web-${duty._id}-${Date.now()}`, source: "web" } }); setLastLocation(position); setNotice("Location synchronized."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not synchronize location."); }
    finally { setBusy(false); }
  }

  async function scanCheckpoint(event: FormEvent) {
    event.preventDefault(); if (!duty?._id || !token.trim()) return;
    setBusy(true); setError(""); setNotice("");
    try { const position = await getPosition(); if (!position) throw new Error("Location permission is required for a patrol scan."); await apiFetch("/guard/checkpoints/scan", { method: "POST", body: { dutyId: duty._id, token: token.trim(), ...position, scannedAt: new Date().toISOString() } }); setToken(""); setNotice("Checkpoint recorded."); await load(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not record checkpoint."); }
    finally { setBusy(false); }
  }

  return <AppShell><div className="mx-auto w-full max-w-[1100px] space-y-6"><PageHeader eyebrow="Security duty" title="Watchman dashboard" description="Start duty before tracking or patrol activity. Tracking never runs outside an active duty." action={<button type="button" className={secondary} onClick={() => void load()}><RefreshCw className="h-3.5 w-3.5" />Refresh</button>} />{error && <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">{error}</div>}{notice && <div role="status" className="rounded-xl border border-emerald/20 bg-emerald/[0.07] px-4 py-3 text-sm text-emerald">{notice}</div>}{loading ? <LoadingSkeleton count={7} /> : <><section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card"><div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" /><h2 className="text-base font-semibold">Duty management</h2></div><p className="mt-2 text-xs text-muted-foreground">{duty ? `Shift: ${duty.shiftName || "Assigned shift"}` : "You are currently off duty."}</p></div><StatusBadge variant={duty?.status === "active" ? "success" : "neutral"}>{duty?.status === "active" ? "Active duty" : "Off duty"}</StatusBadge></div><div className="mt-5 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-muted/50 p-3"><Clock3 className="h-4 w-4 text-primary" /><p className="mt-2 text-[11px] text-muted-foreground">Started</p><p className="mt-1 text-sm font-medium">{formatDateTime(duty?.startTime) || "Not started"}</p></div><div className="rounded-xl bg-muted/50 p-3"><Radio className="h-4 w-4 text-primary" /><p className="mt-2 text-[11px] text-muted-foreground">Tracking</p><p className="mt-1 text-sm font-medium">{duty?.status === "active" ? "Enabled during duty" : "Stopped"}</p></div><div className="rounded-xl bg-muted/50 p-3"><MapPin className="h-4 w-4 text-primary" /><p className="mt-2 text-[11px] text-muted-foreground">Last location</p><p className="mt-1 text-sm font-medium">{lastLocation ? `${lastLocation.latitude.toFixed(4)}, ${lastLocation.longitude.toFixed(4)}` : "Not synchronized"}</p></div></div><div className="mt-5 flex flex-wrap gap-2">{duty?.status === "active" ? <><button type="button" className={secondary} onClick={() => void syncLocation()} disabled={busy}><MapPin className="h-3.5 w-3.5" />Sync location</button><button type="button" className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-destructive px-3.5 text-xs font-medium text-destructive-foreground disabled:opacity-50" onClick={() => void endDuty()} disabled={busy}><LogOut className="h-3.5 w-3.5" />End duty</button></> : <button type="button" className={button} onClick={() => void startDuty()} disabled={busy}><LogIn className="h-3.5 w-3.5" />Start duty</button>}</div></section><section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-semibold">Patrol checkpoints</h2><p className="mt-1 text-xs text-muted-foreground">Scan the QR token at each checkpoint while on active duty.</p></div><StatusBadge variant="info" size="sm">{completed.length}/{checkpoints.length} complete</StatusBadge></div><form onSubmit={scanCheckpoint} className="flex flex-col gap-2 sm:flex-row"><input className={input} value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste scanned checkpoint token" disabled={duty?.status !== "active" || busy} /><button type="submit" className={button} disabled={duty?.status !== "active" || busy || !token.trim()}><CheckCircle2 className="h-3.5 w-3.5" />Record scan</button></form><div className="mt-4 grid gap-2 sm:grid-cols-2">{checkpoints.length === 0 ? <p className="text-sm text-muted-foreground">No active checkpoints have been configured.</p> : checkpoints.map((checkpoint) => { const done = completed.some((row) => String(row.checkpointId) === checkpoint._id); return <div key={checkpoint._id} className="flex items-center justify-between rounded-xl border border-border/70 p-3"><div><p className="text-sm font-medium">{checkpoint.name}</p><p className="mt-1 text-xs text-muted-foreground">{checkpoint.area || "Assigned patrol area"}</p></div><StatusBadge variant={done ? "success" : "neutral"} size="sm">{done ? "Scanned" : "Pending"}</StatusBadge></div>; })}</div></section></>}</div></AppShell>;
}
