"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/app/lib/api";

type SetupRow = { rowNumber: number; buildingName: string; wingName: string; flatNumber: string; bhkType: string; carpetArea?: number | null; builtupArea?: number | null; occupancyStatus?: string; parkingAvailable?: boolean; parkingSlots?: number; parkingType?: string; parkingNumber?: string; maintenanceEnabled?: boolean; maintenanceCalculationType?: "fixed" | "per_sqft"; maintenanceAreaBasis?: "carpet" | "builtup"; maintenanceAmount?: number | null; maintenanceParkingChargePerSlot?: number | null; maintenanceRentalSurchargePercent?: number | null; maintenanceEffectiveFrom?: string | null; action: string; errors: string[] };
type WingForm = { name: string; floors: string; startFloor: string; flatsPerFloor: string; flatPrefix: string; flatSuffix: string; customNumbers: string; excludedFloors: string; excludedNumbers: string; bhkType: string; carpetArea: string; builtupArea: string; occupancyStatus: string; parkingAvailable: boolean; parkingSlots: string; parkingType: string };
type BuildingForm = { name: string; details: string; wings: WingForm[] };
type MaintenanceRuleForm = { name: string; buildingName: string; bhkType: string; areaBasis: "carpet" | "builtup"; areaMin: string; areaMax: string; parking: "any" | "yes" | "no"; amountMode: "fixed" | "per_sqft"; amount: string; additionalCharge: string; rentalPercent: string };
type PricingRule = { name: string; description: string; priority: number; enabled: boolean; effectiveFrom: string; effectiveTo: string | null; conditions: { flatType: string | string[]; buildingId?: string; areaBasis: "carpet" | "builtup"; areaMin: number | null; areaMax: number | null; parkingAvailable: boolean | "any"; occupancy: "any" }; amountMode: "fixed" | "per_sqft"; baseAmountPaise: number; perSqftRatePaise: number; additionalChargePaise: number; isDefault: boolean };

const input = "h-10 w-full rounded-[10px] border border-input bg-background px-3 text-sm outline-none focus:border-primary";
const smallButton = "rounded-[10px] border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground";
const primaryButton = "rounded-[10px] bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

const emptyWing = (): WingForm => ({ name: "A", floors: "1", startFloor: "1", flatsPerFloor: "4", flatPrefix: "", flatSuffix: "", customNumbers: "", excludedFloors: "", excludedNumbers: "", bhkType: "2 BHK", carpetArea: "", builtupArea: "", occupancyStatus: "unknown", parkingAvailable: false, parkingSlots: "0", parkingType: "open" });
const emptyBuilding = (): BuildingForm => ({ name: "", details: "", wings: [emptyWing()] });
const emptyMaintenanceRule = (): MaintenanceRuleForm => ({ name: "", buildingName: "__all__", bhkType: "1 RK", areaBasis: "carpet", areaMin: "", areaMax: "", parking: "any", amountMode: "fixed", amount: "", additionalCharge: "0", rentalPercent: "0" });

export default function StructureSetupPanel({ onCompleted }: { onCompleted: () => Promise<void> | void }) {
  const [tab, setTab] = useState<"quick" | "excel">("quick");
  const [buildings, setBuildings] = useState<BuildingForm[]>([emptyBuilding()]);
  const [maintenanceRules, setMaintenanceRules] = useState<MaintenanceRuleForm[]>([]);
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

  function updateMaintenanceRule(index: number, value: Partial<MaintenanceRuleForm>) {
    setMaintenanceRules((current) => current.map((rule, itemIndex) => itemIndex === index ? { ...rule, ...value } : rule));
  }

  function validateMaintenanceRules() {
    const rules = maintenanceRules.filter((rule) => rule.name.trim() || rule.amount.trim() || rule.areaMin.trim() || rule.areaMax.trim());
    for (const rule of rules) {
      const amount = Number(rule.amount);
      const min = rule.areaMin.trim() ? Number(rule.areaMin) : null;
      const max = rule.areaMax.trim() ? Number(rule.areaMax) : null;
      if (!rule.name.trim() || !rule.bhkType.trim()) return "Every maintenance row needs a name and property type.";
      if (!Number.isFinite(amount) || amount < 0) return `Enter a valid amount for ${rule.name}.`;
      if ((min !== null && (!Number.isFinite(min) || min < 0)) || (max !== null && (!Number.isFinite(max) || max < 0)) || (min !== null && max !== null && min > max)) return `Enter a valid area range for ${rule.name}.`;
      if (rule.amountMode === "per_sqft" && min === null && max === null) return `Add an area range for the per-square-foot rule ${rule.name}.`;
      if (!Number.isFinite(Number(rule.rentalPercent)) || Number(rule.rentalPercent) < 0 || Number(rule.rentalPercent) > 100) return `Rental surcharge must be between 0 and 100% for ${rule.name}.`;
    }
    return null;
  }

  async function saveInitialMaintenanceRules(createdBuildings: Array<{ _id: string; name: string }>) {
    const rows = maintenanceRules.filter((rule) => rule.name.trim() || rule.amount.trim() || rule.areaMin.trim() || rule.areaMax.trim());
    if (rows.length === 0) return;
    const missingBuilding = rows.find((rule) => rule.buildingName !== "__all__" && !createdBuildings.some((item) => item.name.trim().toLowerCase() === rule.buildingName.trim().toLowerCase()));
    if (missingBuilding) throw new Error(`Building "${missingBuilding.buildingName}" was not found for ${missingBuilding.name}.`);
    const effectiveFrom = new Date().toISOString().slice(0, 10);
    const rules: PricingRule[] = rows.map((rule) => {
      const building = createdBuildings.find((item) => item.name.trim().toLowerCase() === rule.buildingName.trim().toLowerCase());
      const amount = Number(rule.amount);
      const flatTypes = rule.bhkType.split(",").map((value) => value.trim()).filter(Boolean);
      return {
        name: rule.name.trim(),
        description: "Created during building setup",
        priority: 0,
        enabled: true,
        effectiveFrom,
        effectiveTo: null,
        conditions: {
          flatType: flatTypes.length > 1 ? flatTypes : flatTypes[0] || "any",
          ...(rule.buildingName !== "__all__" && building ? { buildingId: building._id } : {}),
          areaBasis: rule.areaBasis,
          areaMin: rule.areaMin.trim() ? Number(rule.areaMin) : null,
          areaMax: rule.areaMax.trim() ? Number(rule.areaMax) : null,
          parkingAvailable: rule.parking === "any" ? "any" : rule.parking === "yes",
          occupancy: "any",
        },
        amountMode: rule.amountMode,
        baseAmountPaise: rule.amountMode === "fixed" ? Math.round(amount * 100) : 0,
        perSqftRatePaise: rule.amountMode === "per_sqft" ? Math.round(amount * 100) : 0,
        additionalChargePaise: Math.round(Number(rule.additionalCharge || 0) * 100),
        isDefault: false,
      };
    });
    const pricing = await apiFetch<{ plans: Array<{ _id: string; status: string }> }>("/admin/maintenance/pricing");
    const active = pricing.plans.find((plan) => plan.status === "active");
    if (!active) {
      const created = await apiFetch<{ plan: { plan: { _id: string }; draftVersion?: { _id: string }; currentVersion?: { _id: string } } }>("/admin/maintenance/pricing", {
        method: "POST",
        body: {
          name: "Initial building maintenance rules",
          description: "Area and parking-based maintenance rules created during building setup.",
          effectiveFrom,
          effectiveTo: null,
          version: { name: "Initial setup", description: "Initial area and parking maintenance matrix.", effectiveFrom, effectiveTo: null, rules, parkingCharges: [], rentalSurcharge: { enabled: false, mode: "percentage", percent: 0, fixedPaise: 0, basis: "base", effectiveFrom, effectiveTo: null }, defaultRuleId: null },
        },
      });
      const planId = created.plan.plan._id;
      const versionId = created.plan.draftVersion?._id ?? created.plan.currentVersion?._id;
      await apiFetch(`/admin/maintenance/pricing/${planId}/activate`, { method: "POST", body: versionId ? { versionId } : {} });
      return;
    }
    const detail = await apiFetch<{ plan: { name: string; description?: string; effectiveFrom: string; effectiveTo?: string | null }; activeVersion?: { name?: string; description?: string; effectiveFrom?: string; effectiveTo?: string | null; rules?: PricingRule[]; parkingCharges?: unknown[]; rentalSurcharge?: Record<string, unknown>; defaultRuleId?: string | null }; currentVersion?: { name?: string; description?: string; effectiveFrom?: string; effectiveTo?: string | null; rules?: PricingRule[]; parkingCharges?: unknown[]; rentalSurcharge?: Record<string, unknown>; defaultRuleId?: string | null } }>(`/admin/maintenance/pricing/${active._id}`);
    const source = detail.activeVersion ?? detail.currentVersion;
    const updated = await apiFetch<{ plan: { draftVersion?: { _id: string }; currentVersion?: { _id: string } } }>(`/admin/maintenance/pricing/${active._id}`, {
      method: "PATCH",
      body: {
        version: {
          name: source?.name ?? detail.plan.name,
          description: source?.description ?? detail.plan.description ?? "",
          effectiveFrom: source?.effectiveFrom ?? effectiveFrom,
          effectiveTo: source?.effectiveTo ?? null,
          rules: [...(source?.rules ?? []), ...rules],
          parkingCharges: source?.parkingCharges ?? [],
          rentalSurcharge: source?.rentalSurcharge ?? { enabled: false, mode: "percentage", percent: 0, fixedPaise: 0, basis: "base", effectiveFrom, effectiveTo: null },
          defaultRuleId: source?.defaultRuleId ?? null,
        },
      },
    });
    const versionId = updated.plan.draftVersion?._id ?? updated.plan.currentVersion?._id;
    await apiFetch(`/admin/maintenance/pricing/${active._id}/activate`, { method: "POST", body: versionId ? { versionId } : {} });
  }

  async function previewQuickSetup() {
    const maintenanceError = validateMaintenanceRules();
    if (maintenanceError) { setError(maintenanceError); return; }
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
      const editableRows = rows.map((row) => ({ buildingName: row.buildingName, wingName: row.wingName, flatNumber: row.flatNumber, bhkType: row.bhkType, carpetArea: row.carpetArea, builtupArea: row.builtupArea, occupancyStatus: row.occupancyStatus, parkingAvailable: row.parkingAvailable, parkingSlots: row.parkingSlots, parkingType: row.parkingType, parkingNumber: row.parkingNumber, maintenanceEnabled: row.maintenanceEnabled, maintenanceCalculationType: row.maintenanceCalculationType, maintenanceAreaBasis: row.maintenanceAreaBasis, maintenanceAmount: row.maintenanceAmount, maintenanceParkingChargePerSlot: row.maintenanceParkingChargePerSlot, maintenanceRentalSurchargePercent: row.maintenanceRentalSurchargePercent, maintenanceEffectiveFrom: row.maintenanceEffectiveFrom }));
      const result = await apiFetch<{ result: { flatsCreated: number; reused: number } }>("/society-structure/setup/execute", { method: "POST", body: { setupId, confirm: true, rows: editableRows } });
      let maintenanceMessage = "";
      const configuredMaintenanceRules = maintenanceRules.filter((rule) => rule.name.trim() || rule.amount.trim() || rule.areaMin.trim() || rule.areaMax.trim());
      if (configuredMaintenanceRules.length > 0) {
        const hierarchy = await apiFetch<{ hierarchy: Array<{ _id: string; name: string }> }>("/society-structure");
        await saveInitialMaintenanceRules(hierarchy.hierarchy);
        maintenanceMessage = ` ${configuredMaintenanceRules.length} maintenance rule${configuredMaintenanceRules.length === 1 ? "" : "s"} activated.`;
      }
      setMessage(`Setup completed: ${result.result.flatsCreated} new flat(s), ${result.result.reused} existing flat(s) reused.${maintenanceMessage}`); setSetupId(""); setRows([]); setMaintenanceRules([]); await loadHistory(); await onCompleted();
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
        <div className="rounded-xl border border-primary/25 bg-primary/[0.03] p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">Initial maintenance matrix (optional)</p>
              <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">Create multiple sizes for the same property type now. Add separate rows for parking and no parking—for example, 1 RK 750 sq. ft. with parking and 1 RK 750 sq. ft. without parking.</p>
            </div>
            <button type="button" className={smallButton} onClick={() => setMaintenanceRules((current) => [...current, emptyMaintenanceRule()])}>+ Add maintenance row</button>
          </div>
          {maintenanceRules.length === 0 ? <p className="mt-3 text-xs text-muted-foreground">No initial maintenance rules added. You can configure them later from Maintenance rates.</p> : <div className="mt-3 space-y-3">
            {maintenanceRules.map((rule, ruleIndex) => <div key={ruleIndex} className="rounded-lg border border-border/70 bg-background p-3">
              <div className="mb-3 flex items-center justify-between"><p className="text-xs font-semibold">Maintenance option {ruleIndex + 1}</p><button type="button" className="text-xs font-medium text-destructive hover:underline" onClick={() => setMaintenanceRules((current) => current.filter((_, index) => index !== ruleIndex))}>Remove</button></div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-medium">Rule name<input className={input} value={rule.name} onChange={(event) => updateMaintenanceRule(ruleIndex, { name: event.target.value })} placeholder="1 RK 750 sq ft parking" /></label>
                <label className="text-xs font-medium">Building<select className={input} value={rule.buildingName} onChange={(event) => updateMaintenanceRule(ruleIndex, { buildingName: event.target.value })}><option value="__all__">All buildings</option>{buildings.filter((building) => building.name.trim()).map((building, index) => <option key={`${building.name}-${index}`} value={building.name}>{building.name}</option>)}</select></label>
                <label className="text-xs font-medium">Property type<input className={input} value={rule.bhkType} onChange={(event) => updateMaintenanceRule(ruleIndex, { bhkType: event.target.value })} placeholder="1 RK or 1 BHK; comma-separated allowed" /></label>
                <label className="text-xs font-medium">Area basis<select className={input} value={rule.areaBasis} onChange={(event) => updateMaintenanceRule(ruleIndex, { areaBasis: event.target.value as MaintenanceRuleForm["areaBasis"] })}><option value="carpet">Carpet area</option><option value="builtup">Built-up area</option></select></label>
                <label className="text-xs font-medium">Minimum area<input type="number" min="0" className={input} value={rule.areaMin} onChange={(event) => updateMaintenanceRule(ruleIndex, { areaMin: event.target.value })} placeholder="750" /></label>
                <label className="text-xs font-medium">Maximum area<input type="number" min="0" className={input} value={rule.areaMax} onChange={(event) => updateMaintenanceRule(ruleIndex, { areaMax: event.target.value })} placeholder="750 or 900" /></label>
                <label className="text-xs font-medium">Parking<select className={input} value={rule.parking} onChange={(event) => updateMaintenanceRule(ruleIndex, { parking: event.target.value as MaintenanceRuleForm["parking"] })}><option value="any">With or without parking</option><option value="yes">With parking</option><option value="no">Without parking</option></select></label>
                <label className="text-xs font-medium">Amount type<select className={input} value={rule.amountMode} onChange={(event) => updateMaintenanceRule(ruleIndex, { amountMode: event.target.value as MaintenanceRuleForm["amountMode"] })}><option value="fixed">Fixed monthly amount</option><option value="per_sqft">Per sq. ft.</option></select></label>
                <label className="text-xs font-medium">{rule.amountMode === "per_sqft" ? "Rate (₹ / sq ft)" : "Monthly amount (₹)"}<input type="number" min="0" step="0.01" className={input} value={rule.amount} onChange={(event) => updateMaintenanceRule(ruleIndex, { amount: event.target.value })} placeholder="2500" /></label>
                <label className="text-xs font-medium">Additional charge (₹)<input type="number" min="0" step="0.01" className={input} value={rule.additionalCharge} onChange={(event) => updateMaintenanceRule(ruleIndex, { additionalCharge: event.target.value })} /></label>
                <label className="text-xs font-medium">Rented surcharge (%)<input type="number" min="0" max="100" step="0.01" className={input} value={rule.rentalPercent} onChange={(event) => updateMaintenanceRule(ruleIndex, { rentalPercent: event.target.value })} /></label>
              </div>
            </div>)}
          </div>}
        </div>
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
