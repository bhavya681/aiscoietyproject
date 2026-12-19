"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/app/lib/api";

type SetupRow = { rowNumber: number; buildingName: string; wingName: string; flatNumber: string; bhkType: string; carpetArea?: number | null; builtupArea?: number | null; occupancyStatus?: string; parkingAvailable?: boolean; parkingSlots?: number; parkingType?: string; action: string; errors: string[] };
type WingForm = { name: string; floors: string; startFloor: string; flatsPerFloor: string; flatPrefix: string; flatSuffix: string; customNumbers: string; excludedFloors: string; excludedNumbers: string; bhkType: string; carpetArea: string; builtupArea: string; occupancyStatus: string; parkingAvailable: boolean; parkingSlots: string; parkingType: string };
type BuildingForm = { name: string; details: string; wings: WingForm[] };

const input = "h-10 w-full rounded-[10px] border border-input bg-background px-3 text-sm outline-none focus:border-primary";
const smallButton = "rounded-[10px] border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground";
const primaryButton = "rounded-[10px] bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

const emptyWing = (): WingForm => ({ name: "A", floors: "1", startFloor: "1", flatsPerFloor: "4", flatPrefix: "", flatSuffix: "", customNumbers: "", excludedFloors: "", excludedNumbers: "", bhkType: "2 BHK", carpetArea: "", builtupArea: "", occupancyStatus: "unknown", parkingAvailable: false, parkingSlots: "0", parkingType: "open" });
const emptyBuilding = (): BuildingForm => ({ name: "", details: "", wings: [emptyWing()] });

export default function StructureSetupPanel({ onCompleted }: { onCompleted: () => Promise<void> | void }) {
  const [tab, setTab] = useState<"quick" | "excel">("quick");
  const [buildings, setBuildings] = useState<BuildingForm[]>([emptyBuilding()]);
  const [rows, setRows] = useState<SetupRow[]>([]);
  const [setupId, setSetupId] = useState("");
  const [mode, setMode] = useState<"all_or_nothing" | "valid_only">("all_or_nothing");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState<Array<{ source: string; mode: string; status: string; summary?: Record<string, number>; createdAt: string }>>([]);

  const summary = useMemo(() => rows.reduce<Record<string, number>>((acc, row) => { acc[row.action] = (acc[row.action] ?? 0) + 1; return acc; }, {}), [rows]);
  const invalidCount = (summary.invalid ?? 0) + (summary.duplicate ?? 0);

  const loadHistory = useCallback(async () => {
    try { const result = await apiFetch<{ history: typeof history }>("/society-structure/setup/history"); setHistory(result.history); } catch { /* history is supplementary */ }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadHistory(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadHistory]);

  function updateBuilding(index: number, value: Partial<BuildingForm>) {
    setBuildings((current) => current.map((building, itemIndex) => itemIndex === index ? { ...building, ...value } : building));
  }

  function updateWing(buildingIndex: number, wingIndex: number, value: Partial<WingForm>) {
    setBuildings((current) => current.map((building, itemIndex) => itemIndex !== buildingIndex ? building : { ...building, wings: building.wings.map((wing, index) => index === wingIndex ? { ...wing, ...value } : wing) }));
  }

  function clearFeedback() { setError(""); setMessage(""); }

  async function previewQuickSetup() {
    clearFeedback(); setBusy(true); setRows([]); setSetupId("");
    try {
      const result = await apiFetch<{ setupId: string; rows: SetupRow[] }>("/society-structure/setup/preview", { method: "POST", body: { buildings, mode, idempotencyKey: `quick-${Date.now()}-${Math.random().toString(36).slice(2)}` } });
      setSetupId(result.setupId); setRows(result.rows); setMessage("Preview ready. Review the rows before confirming.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not prepare preview."); } finally { setBusy(false); }
  }

  async function previewExcel() {
    if (!file) { setError("Choose an .xlsx file first."); return; }
    clearFeedback(); setBusy(true); setRows([]); setSetupId("");
    try {
      const form = new FormData(); form.append("file", file); form.append("mode", mode); form.append("idempotencyKey", `excel-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      const response = await fetch("/api/society-structure/setup/preview", { method: "POST", body: form, credentials: "same-origin" });
      const result = await response.json() as { setupId?: string; rows?: SetupRow[]; message?: string };
      if (!response.ok) throw new Error(result.message || "Could not import this workbook.");
      setSetupId(result.setupId || ""); setRows(result.rows || []); setMessage("Excel preview ready. Existing records will be reused and never overwritten.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not import this workbook."); } finally { setBusy(false); }
  }

  async function confirmSetup() {
    if (!setupId || !rows.length) return;
    if (mode === "all_or_nothing" && invalidCount) { setError("Fix invalid or duplicate rows, or choose Valid rows only."); return; }
    if (!window.confirm(`Create ${summary.create ?? 0} new flat(s) and reuse ${summary.reuse ?? 0} existing flat(s)?`)) return;
    clearFeedback(); setBusy(true);
    try {
      const editableRows = rows.map((row) => ({ buildingName: row.buildingName, wingName: row.wingName, flatNumber: row.flatNumber, bhkType: row.bhkType, carpetArea: row.carpetArea, builtupArea: row.builtupArea, occupancyStatus: row.occupancyStatus, parkingAvailable: row.parkingAvailable, parkingSlots: row.parkingSlots, parkingType: row.parkingType }));
      const result = await apiFetch<{ result: { flatsCreated: number; reused: number } }>("/society-structure/setup/execute", { method: "POST", body: { setupId, confirm: true, rows: editableRows } });
      setMessage(`Setup completed: ${result.result.flatsCreated} new flat(s), ${result.result.reused} existing flat(s) reused.`); setSetupId(""); setRows([]); await loadHistory(); await onCompleted();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not complete setup."); } finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">Smart setup</p>
          <h2 className="mt-1 text-base font-semibold text-foreground">Create buildings, wings and flats in bulk</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">Preview first. Existing assignments, bills and payments are preserved; imported owner details do not create resident assignments.</p>
        </div>
        <Link className={smallButton} href="/api/society-structure/setup/template">Download Excel template</Link>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-b border-border pb-3">
        <button type="button" onClick={() => setTab("quick")} className={tab === "quick" ? primaryButton : smallButton}>Quick setup</button>
        <button type="button" onClick={() => setTab("excel")} className={tab === "excel" ? primaryButton : smallButton}>Import Excel</button>
        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground"><span>On errors</span><select className="h-9 rounded-[9px] border border-border bg-background px-2" value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}><option value="all_or_nothing">Block all</option><option value="valid_only">Create valid rows only</option></select></label>
      </div>

      {tab === "quick" ? <div className="mt-4 space-y-4">
        {buildings.map((building, buildingIndex) => <div key={buildingIndex} className="rounded-xl border border-border bg-background p-4">
          <div className="mb-3 flex items-center justify-between"><p className="text-sm font-semibold">Building {buildingIndex + 1}</p>{buildings.length > 1 && <button type="button" className={smallButton} onClick={() => setBuildings((current) => current.filter((_, index) => index !== buildingIndex))}>Remove</button>}</div>
          <div className="grid gap-3 md:grid-cols-2"><label className="text-xs font-medium">Building name<input className={input} value={building.name} onChange={(event) => updateBuilding(buildingIndex, { name: event.target.value })} placeholder="Tower A" /></label><label className="text-xs font-medium">Details (optional)<input className={input} value={building.details} onChange={(event) => updateBuilding(buildingIndex, { details: event.target.value })} placeholder="Residential tower" /></label></div>
          <div className="mt-4 space-y-3">{building.wings.map((wing, wingIndex) => <div key={wingIndex} className="rounded-lg border border-border/70 p-3">
            <div className="mb-3 flex items-center justify-between"><p className="text-xs font-semibold">Wing {wingIndex + 1}</p>{building.wings.length > 1 && <button type="button" className={smallButton} onClick={() => updateBuilding(buildingIndex, { wings: building.wings.filter((_, index) => index !== wingIndex) })}>Remove wing</button>}</div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs font-medium">Wing name<input className={input} value={wing.name} onChange={(event) => updateWing(buildingIndex, wingIndex, { name: event.target.value })} /></label><label className="text-xs font-medium">Floors<input type="number" min="0" className={input} value={wing.floors} onChange={(event) => updateWing(buildingIndex, wingIndex, { floors: event.target.value })} /></label><label className="text-xs font-medium">Starting floor<input type="number" className={input} value={wing.startFloor} onChange={(event) => updateWing(buildingIndex, wingIndex, { startFloor: event.target.value })} /></label><label className="text-xs font-medium">Flats / floor<input type="number" min="0" className={input} value={wing.flatsPerFloor} onChange={(event) => updateWing(buildingIndex, wingIndex, { flatsPerFloor: event.target.value })} /></label></div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs font-medium">BHK type<input className={input} value={wing.bhkType} onChange={(event) => updateWing(buildingIndex, wingIndex, { bhkType: event.target.value })} /></label><label className="text-xs font-medium">Carpet area<input className={input} value={wing.carpetArea} onChange={(event) => updateWing(buildingIndex, wingIndex, { carpetArea: event.target.value })} placeholder="sq ft" /></label><label className="text-xs font-medium">Flat prefix<input className={input} value={wing.flatPrefix} onChange={(event) => updateWing(buildingIndex, wingIndex, { flatPrefix: event.target.value })} placeholder="A-" /></label><label className="text-xs font-medium">Flat suffix<input className={input} value={wing.flatSuffix} onChange={(event) => updateWing(buildingIndex, wingIndex, { flatSuffix: event.target.value })} /></label></div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-medium">Built-up area<input className={input} value={wing.builtupArea} onChange={(event) => updateWing(buildingIndex, wingIndex, { builtupArea: event.target.value })} placeholder="sq ft (optional)" /></label>
              <label className="text-xs font-medium">Occupancy<select className={input} value={wing.occupancyStatus} onChange={(event) => updateWing(buildingIndex, wingIndex, { occupancyStatus: event.target.value })}><option value="unknown">Not specified</option><option value="owner_occupied">Owner occupied</option><option value="rented">Rented</option><option value="vacant">Vacant</option></select></label>
              <label className="flex h-10 items-center gap-2 self-end rounded-[10px] border border-border px-3 text-xs font-medium"><input type="checkbox" checked={wing.parkingAvailable} onChange={(event) => updateWing(buildingIndex, wingIndex, { parkingAvailable: event.target.checked })} className="h-3.5 w-3.5 accent-primary" />Parking available</label>
              {wing.parkingAvailable && <label className="text-xs font-medium">Parking slots<input type="number" min="1" className={input} value={wing.parkingSlots} onChange={(event) => updateWing(buildingIndex, wingIndex, { parkingSlots: event.target.value })} /></label>}
            </div>
            {wing.parkingAvailable && <label className="mt-3 block max-w-sm text-xs font-medium">Parking type<select className={input} value={wing.parkingType} onChange={(event) => updateWing(buildingIndex, wingIndex, { parkingType: event.target.value })}><option value="open">Open</option><option value="covered">Covered</option><option value="stilt">Stilt</option><option value="basement">Basement</option><option value="secured">Secured</option><option value="other">Other</option></select></label>}
            <div className="mt-3 grid gap-3 md:grid-cols-3"><label className="text-xs font-medium">Custom numbers <span className="font-normal text-muted-foreground">(comma-separated)</span><input className={input} value={wing.customNumbers} onChange={(event) => updateWing(buildingIndex, wingIndex, { customNumbers: event.target.value })} placeholder="A-101, A-102" /></label><label className="text-xs font-medium">Exclude floors<input className={input} value={wing.excludedFloors} onChange={(event) => updateWing(buildingIndex, wingIndex, { excludedFloors: event.target.value })} placeholder="0, 13" /></label><label className="text-xs font-medium">Exclude numbers<input className={input} value={wing.excludedNumbers} onChange={(event) => updateWing(buildingIndex, wingIndex, { excludedNumbers: event.target.value })} placeholder="104, 204" /></label></div>
          </div>)}</div>
          <button type="button" className={`${smallButton} mt-3`} onClick={() => updateBuilding(buildingIndex, { wings: [...building.wings, emptyWing()] })}>+ Add wing</button>
        </div>)}
        <button type="button" className={smallButton} onClick={() => setBuildings((current) => [...current, emptyBuilding()])}>+ Add building</button>
        <button type="button" className={`${primaryButton} ml-2`} onClick={previewQuickSetup} disabled={busy}>{busy ? "Preparing preview…" : "Preview generated flats"}</button>
      </div> : <div className="mt-4 rounded-xl border border-dashed border-border bg-background p-5">
        <p className="text-sm font-semibold">Upload your workbook</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Use the template columns. Maximum file size is 1 MB and maximum rows is 5,000. The first sheet is imported.</p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center"><input type="file" accept=".xlsx" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="block w-full text-xs" /><button type="button" className={primaryButton} onClick={previewExcel} disabled={busy}>{busy ? "Reading workbook…" : "Preview Excel"}</button></div>
      </div>}

      {(message || error) && <p className={`mt-4 rounded-xl px-4 py-3 text-xs ${error ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"}`}>{error || message}</p>}
      {rows.length > 0 && <div className="mt-5 overflow-hidden rounded-xl border border-border"><div className="flex flex-col gap-3 bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold">Review before confirming</p><p className="text-xs text-muted-foreground">{summary.create ?? 0} new · {summary.reuse ?? 0} existing · {invalidCount} blocked · edit or remove rows below</p></div><button type="button" className={primaryButton} onClick={confirmSetup} disabled={busy || (mode === "all_or_nothing" && invalidCount > 0)}>{busy ? "Creating…" : "Confirm setup"}</button></div><div className="max-h-80 overflow-auto"><table className="min-w-full text-left text-xs"><thead className="sticky top-0 bg-card text-muted-foreground"><tr><th className="px-4 py-2">Row</th><th className="px-4 py-2">Building</th><th className="px-4 py-2">Wing</th><th className="px-4 py-2">Flat number</th><th className="px-4 py-2">Result</th><th className="px-4 py-2">Validation</th><th className="px-4 py-2">Action</th></tr></thead><tbody>{rows.slice(0, 500).map((row, rowIndex) => <tr key={`${row.rowNumber}-${rowIndex}`} className="border-t border-border/70"><td className="px-4 py-2">{row.rowNumber}</td><td className="px-4 py-2">{row.buildingName || "—"}</td><td className="px-4 py-2">{row.wingName || "—"}</td><td className="px-4 py-2"><input className="h-8 w-28 rounded border border-border bg-background px-2" value={row.flatNumber} onChange={(event) => setRows((current) => current.map((item, index) => index === rowIndex ? { ...item, flatNumber: event.target.value } : item))} /></td><td className="px-4 py-2 capitalize">{row.action}</td><td className="px-4 py-2 text-destructive">{row.errors.join(" ")}</td><td className="px-4 py-2"><button type="button" className="text-xs font-medium text-destructive hover:underline" onClick={() => setRows((current) => current.filter((_, index) => index !== rowIndex))}>Exclude</button></td></tr>)}</tbody></table></div></div>}
      {history.length > 0 && <details className="mt-5"><summary className="cursor-pointer text-xs font-semibold text-muted-foreground">Recent setup history</summary><div className="mt-3 space-y-2">{history.slice(0, 5).map((item, index) => <div key={`${item.createdAt}-${index}`} className="flex flex-col gap-1 rounded-lg border border-border/70 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"><span className="capitalize">{item.source.replace("_", " ")} · {item.status}</span><span className="text-muted-foreground">{new Date(item.createdAt).toLocaleString()}</span></div>)}</div></details>}
    </section>
  );
}
