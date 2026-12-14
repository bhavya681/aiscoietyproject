"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { MapPin, Plus, RefreshCw, ShieldCheck, UserRound } from "lucide-react";

import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import LoadingSkeleton from "@/app/components/ui/LoadingSkeleton";
import { apiFetch } from "@/app/lib/api";
import { formatDateTime } from "@/app/lib/types";

type Member = { _id: string; name: string; email: string; role: string; phone?: string };
type Assignment = { _id: string; userId: string; name: string; email: string; phone: string; employeeId: string; shiftName: string; shiftStart: string; shiftEnd: string; patrolArea: string; active: boolean };
type LiveWatchman = { assignmentId: string; userId: string; name: string; employeeId: string; shiftName: string; patrolArea: string; dutyId: string | null; dutyStatus: string; trackingStatus: string; location: { latitude: number; longitude: number; accuracy: number | null; recordedAt: string } | null };
type Checkpoint = { _id: string; name: string; description: string; area: string; active: boolean; expectedFrequencyMinutes: number; latitude?: number | null; longitude?: number | null; allowedRadiusMetres?: number | null; token?: string };

const input = "h-10 w-full rounded-[10px] border border-input bg-card px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";
const button = "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-border bg-card px-3.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";

export default function SecurityWatchmenPage() {
  const [tab, setTab] = useState<"assignments" | "live" | "checkpoints">("assignments");
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [live, setLive] = useState<LiveWatchman[]>([]);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [shiftName, setShiftName] = useState("");
  const [shiftStart, setShiftStart] = useState("");
  const [shiftEnd, setShiftEnd] = useState("");
  const [patrolArea, setPatrolArea] = useState("");
  const [checkpointName, setCheckpointName] = useState("");
  const [checkpointArea, setCheckpointArea] = useState("");
  const [checkpointDescription, setCheckpointDescription] = useState("");
  const [newToken, setNewToken] = useState("");

  const availableMembers = useMemo(() => members.filter((member) => member.role === "resident"), [members]);

  async function loadAssignments() {
    const [assignmentData, memberData] = await Promise.all([
      apiFetch<{ assignments: Assignment[] }>("/admin/security/assignments"),
      apiFetch<{ members: Member[] }>("/societies/members"),
    ]);
    setAssignments(assignmentData.assignments ?? []);
    setMembers(memberData.members ?? []);
  }

  async function loadLive() {
    const data = await apiFetch<{ watchmen: LiveWatchman[] }>("/admin/security/live");
    setLive(data.watchmen ?? []);
  }

  async function loadCheckpoints() {
    const data = await apiFetch<{ checkpoints: Checkpoint[] }>("/admin/security/checkpoints");
    setCheckpoints(data.checkpoints ?? []);
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      await Promise.all([loadAssignments(), loadLive(), loadCheckpoints()]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load security data.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
    // Initial load intentionally runs once for this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (tab !== "live") return;
    const timer = window.setInterval(() => { void loadLive().catch(() => undefined); }, 45_000);
    return () => window.clearInterval(timer);
  }, [tab]);

  async function assignWatchman(event: FormEvent) {
    event.preventDefault();
    if (!selectedUserId) return;
    setSaving(true); setError(""); setNotice("");
    try {
      await apiFetch("/admin/security/assignments", { method: "POST", body: { userId: selectedUserId, employeeId, shiftName, shiftStart, shiftEnd, patrolArea } });
      setNotice("Watchman access enabled.");
      setSelectedUserId(""); setEmployeeId(""); setShiftName(""); setShiftStart(""); setShiftEnd(""); setPatrolArea("");
      await loadAssignments();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not assign Watchman."); }
    finally { setSaving(false); }
  }

  async function toggleAssignment(row: Assignment) {
    setSaving(true); setError(""); setNotice("");
    try {
      await apiFetch(`/admin/security/assignments/${row._id}`, { method: "PATCH", body: { active: !row.active, reason: row.active ? "Security assignment deactivated" : "Security assignment reactivated" } });
      setNotice(row.active ? "Watchman assignment deactivated." : "Watchman assignment reactivated.");
      await loadAssignments();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not update assignment."); }
    finally { setSaving(false); }
  }

  async function createCheckpoint(event: FormEvent) {
    event.preventDefault();
    if (!checkpointName.trim()) return;
    setSaving(true); setError(""); setNotice(""); setNewToken("");
    try {
      const data = await apiFetch<{ checkpoint: Checkpoint }>("/admin/security/checkpoints", { method: "POST", body: { name: checkpointName, area: checkpointArea, description: checkpointDescription } });
      setNewToken(data.checkpoint.token ?? "");
      setNotice("Checkpoint created. Copy the token into your QR generator before leaving this page.");
      setCheckpointName(""); setCheckpointArea(""); setCheckpointDescription("");
      await loadCheckpoints();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not create checkpoint."); }
    finally { setSaving(false); }
  }

  async function toggleCheckpoint(row: Checkpoint) {
    setSaving(true); setError("");
    try { await apiFetch(`/admin/security/checkpoints/${row._id}`, { method: "PATCH", body: { active: !row.active } }); await loadCheckpoints(); setNotice("Checkpoint updated."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not update checkpoint."); }
    finally { setSaving(false); }
  }

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1480px] space-y-6">
        <PageHeader eyebrow="Society security" title="Security & Watchmen" description="Manage assignments, duty status, live tracking, and QR patrol checkpoints from one place." action={<button type="button" className={secondary} onClick={() => void load()}><RefreshCw className="h-3.5 w-3.5" />Refresh</button>} />
        {error && <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">{error}</div>}
        {notice && <div role="status" className="rounded-xl border border-emerald/20 bg-emerald/[0.07] px-4 py-3 text-sm text-emerald">{notice}</div>}
        <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
          {(["assignments", "live", "checkpoints"] as const).map((key) => <button type="button" key={key} onClick={() => setTab(key)} className={`rounded-lg px-3 py-2 text-xs font-medium capitalize ${tab === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{key === "assignments" ? "Watchmen" : key === "live" ? "Live tracking" : "Patrol checkpoints"}</button>)}
        </div>
        {loading ? <LoadingSkeleton count={6} /> : tab === "assignments" ? <AssignmentsTab assignments={assignments} members={availableMembers} selectedUserId={selectedUserId} setSelectedUserId={setSelectedUserId} employeeId={employeeId} setEmployeeId={setEmployeeId} shiftName={shiftName} setShiftName={setShiftName} shiftStart={shiftStart} setShiftStart={setShiftStart} shiftEnd={shiftEnd} setShiftEnd={setShiftEnd} patrolArea={patrolArea} setPatrolArea={setPatrolArea} saving={saving} onSubmit={assignWatchman} onToggle={toggleAssignment} /> : tab === "live" ? <LiveTab rows={live} onRefresh={() => void loadLive()} /> : <CheckpointsTab rows={checkpoints} name={checkpointName} setName={setCheckpointName} area={checkpointArea} setArea={setCheckpointArea} description={checkpointDescription} setDescription={setCheckpointDescription} saving={saving} onSubmit={createCheckpoint} onToggle={toggleCheckpoint} newToken={newToken} />}
      </div>
    </AppShell>
  );
}

function AssignmentsTab(props: { assignments: Assignment[]; members: Member[]; selectedUserId: string; setSelectedUserId: (v: string) => void; employeeId: string; setEmployeeId: (v: string) => void; shiftName: string; setShiftName: (v: string) => void; shiftStart: string; setShiftStart: (v: string) => void; shiftEnd: string; setShiftEnd: (v: string) => void; patrolArea: string; setPatrolArea: (v: string) => void; saving: boolean; onSubmit: (e: FormEvent) => void; onToggle: (row: Assignment) => void }) {
  return <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
    <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-semibold">Assigned Watchmen</h2><p className="mt-1 text-xs text-muted-foreground">Only active assignments can start duty or send location updates.</p></div><StatusBadge variant="info" size="sm">{props.assignments.filter((r) => r.active).length} active</StatusBadge></div><div className="space-y-2">{props.assignments.length === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No Watchmen assigned yet.</p> : props.assignments.map((row) => <div key={row._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-3"><div className="flex min-w-0 items-center gap-3"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><UserRound className="h-4 w-4" /></div><div className="min-w-0"><p className="truncate text-sm font-medium">{row.name}</p><p className="truncate text-xs text-muted-foreground">{row.employeeId || row.email} {row.shiftName ? `· ${row.shiftName}` : ""}</p></div></div><div className="flex items-center gap-2"><StatusBadge variant={row.active ? "success" : "neutral"} size="sm">{row.active ? "Active" : "Inactive"}</StatusBadge><button type="button" className={secondary} disabled={props.saving} onClick={() => props.onToggle(row)}>{row.active ? "Deactivate" : "Reactivate"}</button></div></div>)}</div></section>
    <form onSubmit={props.onSubmit} className="rounded-2xl border border-border/80 bg-card p-5 shadow-card"><h2 className="text-sm font-semibold">Assign existing member</h2><p className="mt-1 text-xs leading-relaxed text-muted-foreground">The member receives a dedicated Watchman mode and can only access security operations.</p><div className="mt-4 space-y-3"><label className="block text-xs font-medium">Member<select className={`${input} mt-1`} value={props.selectedUserId} onChange={(e) => props.setSelectedUserId(e.target.value)} required><option value="">Select resident</option>{props.members.map((m) => <option key={m._id} value={m._id}>{m.name} · {m.email}</option>)}</select></label><label className="block text-xs font-medium">Employee ID<input className={`${input} mt-1`} value={props.employeeId} onChange={(e) => props.setEmployeeId(e.target.value)} placeholder="Optional" /></label><label className="block text-xs font-medium">Shift name<input className={`${input} mt-1`} value={props.shiftName} onChange={(e) => props.setShiftName(e.target.value)} placeholder="Night shift" /></label><div className="grid grid-cols-2 gap-2"><label className="block text-xs font-medium">Starts<input type="time" className={`${input} mt-1`} value={props.shiftStart} onChange={(e) => props.setShiftStart(e.target.value)} /></label><label className="block text-xs font-medium">Ends<input type="time" className={`${input} mt-1`} value={props.shiftEnd} onChange={(e) => props.setShiftEnd(e.target.value)} /></label></div><label className="block text-xs font-medium">Patrol area<input className={`${input} mt-1`} value={props.patrolArea} onChange={(e) => props.setPatrolArea(e.target.value)} placeholder="Main gate and towers" /></label><button type="submit" className={`${button} w-full`} disabled={props.saving}><Plus className="h-3.5 w-3.5" />{props.saving ? "Saving..." : "Assign Watchman"}</button></div></form>
  </div>;
}

function LiveTab({ rows, onRefresh }: { rows: LiveWatchman[]; onRefresh: () => void }) { return <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-semibold">Live duty status</h2><p className="mt-1 text-xs text-muted-foreground">Refreshes every 45 seconds while this tab is open. Old coordinates are marked stale.</p></div><button type="button" className={secondary} onClick={onRefresh}><RefreshCw className="h-3.5 w-3.5" />Refresh</button></div><div className="grid gap-3 md:grid-cols-2">{rows.length === 0 ? <p className="col-span-full rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No active Watchman assignments.</p> : rows.map((row) => <div key={row.assignmentId} className="rounded-xl border border-border/70 p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold">{row.name}</p><p className="mt-1 text-xs text-muted-foreground">{row.employeeId || "No employee ID"} · {row.shiftName || "No shift"}</p></div><StatusBadge variant={row.trackingStatus === "updating" ? "success" : row.trackingStatus === "stale" ? "warning" : "neutral"} size="sm">{row.trackingStatus.replace("_", " ")}</StatusBadge></div><div className="mt-4 grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg bg-muted/50 p-2"><span className="block text-muted-foreground">Duty</span><span className="mt-1 block font-medium capitalize">{row.dutyStatus.replace("_", " ")}</span></div><div className="rounded-lg bg-muted/50 p-2"><span className="block text-muted-foreground">Last update</span><span className="mt-1 block font-medium">{row.location ? formatDateTime(row.location.recordedAt) : "No location"}</span></div></div>{row.location && <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5 text-primary" />{row.location.latitude.toFixed(5)}, {row.location.longitude.toFixed(5)} · ±{Math.round(row.location.accuracy ?? 0)}m</p>}</div>)}</div></section>; }

function CheckpointsTab(props: { rows: Checkpoint[]; name: string; setName: (v: string) => void; area: string; setArea: (v: string) => void; description: string; setDescription: (v: string) => void; saving: boolean; onSubmit: (e: FormEvent) => void; onToggle: (row: Checkpoint) => void; newToken: string }) { return <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]"><section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card"><div className="mb-4 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /><div><h2 className="text-sm font-semibold">QR patrol checkpoints</h2><p className="mt-1 text-xs text-muted-foreground">A scan is accepted only during active duty and only for this society.</p></div></div><div className="space-y-2">{props.rows.length === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No checkpoints configured.</p> : props.rows.map((row) => <div key={row._id} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3"><div><p className="text-sm font-medium">{row.name}</p><p className="mt-1 text-xs text-muted-foreground">{row.area || "No area"} · every {row.expectedFrequencyMinutes} min</p></div><button type="button" className={secondary} onClick={() => props.onToggle(row)}>{row.active ? "Deactivate" : "Activate"}</button></div>)}</div></section><form onSubmit={props.onSubmit} className="rounded-2xl border border-border/80 bg-card p-5 shadow-card"><h2 className="text-sm font-semibold">Add checkpoint</h2><div className="mt-4 space-y-3"><label className="block text-xs font-medium">Name<input className={`${input} mt-1`} value={props.name} onChange={(e) => props.setName(e.target.value)} placeholder="Tower A lobby" required /></label><label className="block text-xs font-medium">Area<input className={`${input} mt-1`} value={props.area} onChange={(e) => props.setArea(e.target.value)} placeholder="Tower A" /></label><label className="block text-xs font-medium">Description<textarea className="mt-1 min-h-20 w-full rounded-[10px] border border-input bg-card px-3 py-2 text-sm outline-none focus:border-primary" value={props.description} onChange={(e) => props.setDescription(e.target.value)} /></label><button type="submit" className={`${button} w-full`} disabled={props.saving}><Plus className="h-3.5 w-3.5" />Create checkpoint</button>{props.newToken && <div className="rounded-xl border border-amber/30 bg-amber/10 p-3 text-xs"><p className="font-semibold text-amber">Save this QR token now</p><p className="mt-1 break-all font-mono text-[10px] text-foreground">{props.newToken}</p></div>}</div></form></div>; }
