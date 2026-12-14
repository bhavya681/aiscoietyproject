"use client";

import { useEffect, useState } from "react";
import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { PageSkeleton } from "@/app/components/ui/LoadingSkeleton";
import StructureSetupPanel from "@/app/components/society/StructureSetupPanel";
import { apiFetch } from "@/app/lib/api";

type Flat = { _id: string; number: string; bhkType: string; status: string };
type Wing = { _id: string; name: string; flats: Flat[] };
type Building = { _id: string; name: string; active: boolean; wings: Wing[] };
type Association = {
  _id: string;
  status: string;
  relationship: string;
  userId: { name: string; email: string } | string;
  flatId:
    | { number: string; bhkType?: string; buildingId?: { name: string }; wingId?: { name: string } }
    | string;
};
type Rate = { scope: string; scopeId?: string | null; bhkType: string; amountPaise: number; effectiveFrom: string };

const input =
  "h-10 w-full rounded-[10px] border border-input bg-card px-3 text-sm outline-none focus:border-primary";
const primaryBtn =
  "h-10 rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50";
const ghostBtn =
  "rounded-[10px] border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground";

const BHK_PRESETS = ["1 RK", "1 BHK", "2 BHK", "3 BHK", "4 BHK", "5 BHK"] as const;
const CUSTOM_BHK = "__custom__";

function BhkPicker({
  preset,
  onPreset,
  custom,
  onCustom,
  label = "BHK type",
}: {
  preset: string;
  onPreset: (value: string) => void;
  custom: string;
  onCustom: (value: string) => void;
  label?: string;
}) {
  const isCustom = preset === CUSTOM_BHK;
  return (
    <div>
      <span className="mb-1.5 block text-xs font-medium text-foreground">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {BHK_PRESETS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={preset === option}
            onClick={() => onPreset(option)}
            className={`rounded-[10px] px-3 py-2 text-xs font-medium ${
              preset === option
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {option}
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={isCustom}
          onClick={() => onPreset(CUSTOM_BHK)}
          className={`rounded-[10px] px-3 py-2 text-xs font-medium ${
            isCustom
              ? "bg-primary text-primary-foreground"
              : "border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          Custom
        </button>
      </div>
      {isCustom && (
        <input
          className={`${input} mt-2`}
          value={custom}
          onChange={(event) => onCustom(event.target.value)}
          placeholder="e.g. Studio, 2.5 BHK, 6 BHK"
          maxLength={30}
          aria-label="Custom BHK type"
        />
      )}
    </div>
  );
}

export default function SocietyManagementPage() {
  const [hierarchy, setHierarchy] = useState<Building[]>([]);
  const [requests, setRequests] = useState<Association[]>([]);
  const [members, setMembers] = useState<Array<{ _id: string; name: string; email: string; role: string }>>([]);
  const [tab, setTab] = useState("structure");
  const [highlightedRequestId, setHighlightedRequestId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Step 1 — building
  const [buildingName, setBuildingName] = useState("");
  const [selectedBuilding, setSelectedBuilding] = useState("");
  // Step 2 — wing (within the selected building)
  const [wingName, setWingName] = useState("");
  const [selectedWing, setSelectedWing] = useState("");
  // Step 3 — flats (within the selected wing)
  const [flatNumbers, setFlatNumbers] = useState("");
  const [bhkPreset, setBhkPreset] = useState<string>("2 BHK");
  const [customBhk, setCustomBhk] = useState("");

  const [rates, setRates] = useState<Rate[]>([]);
  const [rateInputs, setRateInputs] = useState<Record<string, string>>({});
  const [savingRates, setSavingRates] = useState(false);
  const [rateBhkPreset, setRateBhkPreset] = useState<string>("2 BHK");
  const [rateCustomBhk, setRateCustomBhk] = useState("");
  const [rateAmount, setRateAmount] = useState("");
  const [sendPeriod, setSendPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [sendDueDate, setSendDueDate] = useState(() => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [sendingBills, setSendingBills] = useState(false);
  const [toUserId, setToUserId] = useState("");

  async function load() {
    try {
      const [structure, association, memberData, config] = await Promise.all([
        apiFetch<{ hierarchy: Building[] }>("/society-structure"),
        apiFetch<{ associations: Association[] }>("/flat-associations"),
        apiFetch<{ members: Array<{ _id: string; name: string; email: string; role: string }> }>("/societies/members"),
        apiFetch<{ configurations: Rate[] }>("/maintenance-config"),
      ]);
      setHierarchy(structure.hierarchy);
      setRequests(association.associations);
      setMembers(memberData.members);
      setRates(config.configurations);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load society management.");
    } finally {
      setLoading(false);
    }
  }

  // Deep links from notifications: ?tab=requests&associationId=<id> opens the
  // approval queue with that request highlighted.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam && ["structure", "requests", "rates", "transfer"].includes(tabParam)) setTab(tabParam);
      const associationId = params.get("associationId");
      if (associationId) {
        setHighlightedRequestId(associationId);
        setTab("requests");
      }
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Bring the linked request into view once the queue has loaded.
  useEffect(() => {
    if (loading || tab !== "requests" || !highlightedRequestId) return;
    const timer = window.setTimeout(() => {
      document.getElementById(`association-request-${highlightedRequestId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loading, tab, highlightedRequestId, requests]);

  async function act<T>(action: () => Promise<T>, success: string): Promise<T | undefined> {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const result = await action();
      setNotice(success);
      await load();
      return result;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action failed.");
      setLoading(false);
      return undefined;
    }
  }

  const selectedBuildingObj = hierarchy.find((building) => building._id === selectedBuilding);
  const buildingWings = selectedBuildingObj?.wings ?? [];
  const selectedWingObj = buildingWings.find((wing) => wing._id === selectedWing);

  // Wizard step is derived from what is selected: building first, then its
  // wing, then flats inside that wing. Clearing a selection steps back.
  const step = !selectedBuildingObj ? 1 : !selectedWingObj ? 2 : 3;

  const effectiveBhk = (bhkPreset === CUSTOM_BHK ? customBhk : bhkPreset).trim();
  const effectiveRateBhk = (rateBhkPreset === CUSTOM_BHK ? rateCustomBhk : rateBhkPreset).trim();

  const parsedFlatNumbers = flatNumbers.split(",").map((number) => number.trim()).filter(Boolean);
  const hasDuplicateFlatNumbers = new Set(parsedFlatNumbers).size !== parsedFlatNumbers.length;

  async function addBuilding() {
    const name = buildingName.trim();
    if (!name) return;
    const result = await act(
      () => apiFetch<{ building: { _id: string } }>("/society-structure", { method: "POST", body: { name } }),
      "Building added. Now add a wing for it.",
    );
    setBuildingName("");
    // Move straight to step 2 so the admin is asked for a wing next.
    if (result?.building?._id) {
      setSelectedBuilding(result.building._id);
      setSelectedWing("");
    }
  }

  async function addWing() {
    const name = wingName.trim();
    if (!name || !selectedBuilding) return;
    const result = await act(
      () =>
        apiFetch<{ wing: { _id: string } }>(`/society-structure/${selectedBuilding}/wings`, {
          method: "POST",
          body: { name },
        }),
      "Wing added. Now add flats in this wing.",
    );
    setWingName("");
    // Move straight to step 3 so the admin is asked for flats next.
    if (result?.wing?._id) {
      setSelectedWing(result.wing._id);
    }
  }

  async function addFlats() {
    if (!selectedWing || parsedFlatNumbers.length === 0 || !effectiveBhk || hasDuplicateFlatNumbers) return;
    const flats = parsedFlatNumbers.map((number) => ({ number, bhkType: effectiveBhk }));
    const result = await act(
      () => apiFetch(`/society-structure/wings/${selectedWing}/flats`, { method: "POST", body: { flats } }),
      "Flat(s) added.",
    );
    if (result !== undefined) setFlatNumbers("");
  }

  function transfer() {
    return act(
      () => apiFetch("/society-admin-transfer", { method: "POST", body: { toUserId } }),
      "Society admin transferred.",
    ).then(() => setToUserId(""));
  }

  function addRate() {
    if (!effectiveRateBhk) {
      setError("Choose a BHK type or enter a custom BHK type.");
      return;
    }
    return act(
      () =>
        apiFetch("/maintenance-config", {
          method: "POST",
          body: { scope: "society", bhkType: effectiveRateBhk, amount: Number(rateAmount), effectiveFrom: new Date().toISOString() },
        }),
      "Maintenance rate saved.",
    ).then(() => setRateAmount(""));
  }

  // Latest society-level rate configured for a BHK type (rates arrive sorted
  // newest first), plus how many flats use that type.
  function societyRateFor(bhkType: string) {
    return rates.find((rate) => rate.scope === "society" && rate.bhkType === bhkType);
  }
  const flatCountByBhk = hierarchy.reduce<Record<string, number>>((counts, building) => {
    for (const wing of building.wings) for (const flat of wing.flats) counts[flat.bhkType] = (counts[flat.bhkType] ?? 0) + 1;
    return counts;
  }, {});

  async function saveAllRates() {
    const entries = BHK_PRESETS.map((bhkType) => ({ bhkType, amount: rateInputs[bhkType]?.trim() ?? "" })).filter(
      (entry) => entry.amount !== "",
    );
    if (entries.length === 0) {
      setError("Enter a monthly amount for at least one BHK type (1 RK, 1 BHK, 2 BHK…).");
      return;
    }
    setSavingRates(true);
    setError("");
    setNotice("");
    try {
      for (const entry of entries) {
        await apiFetch("/maintenance-config", {
          method: "POST",
          body: { scope: "society", bhkType: entry.bhkType, amount: Number(entry.amount), effectiveFrom: new Date().toISOString() },
        });
      }
      setRateInputs({});
      setNotice(`Maintenance rates saved for ${entries.map((entry) => entry.bhkType).join(", ")}.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save maintenance rates.");
    } finally {
      setSavingRates(false);
    }
  }

  async function sendBillsToAll() {
    if (!sendPeriod) {
      setError("Choose the billing period month.");
      return;
    }
    if (!sendDueDate) {
      setError("Choose a due date for these bills.");
      return;
    }
    if (
      !window.confirm(
        `Send ${sendPeriod} maintenance bills to all approved flats at their BHK rates (1 RK / 1 BHK / 2 BHK…)? Each resident will be notified.`,
      )
    )
      return;
    setSendingBills(true);
    setError("");
    setNotice("");
    try {
      const result = await apiFetch<{ created: unknown[]; skipped: string[] }>("/billing/generate-flats", {
        method: "POST",
        body: { billingPeriod: sendPeriod, dueDate: sendDueDate, reason: `Maintenance for ${sendPeriod}` },
      });
      const createdCount = result.created?.length ?? 0;
      const skipped = result.skipped ?? [];
      setNotice(
        `Bills sent to ${createdCount} flat(s) for ${sendPeriod}.${skipped.length > 0 ? ` Skipped: ${skipped.join(", ")}.` : ""}`,
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send maintenance bills.");
    } finally {
      setSendingBills(false);
    }
  }

  function changeBuilding() {
    setSelectedBuilding("");
    setSelectedWing("");
    setWingName("");
    setFlatNumbers("");
  }

  function changeWing() {
    setSelectedWing("");
    setFlatNumbers("");
  }

  const steps = [
    { number: 1, label: "Building" },
    { number: 2, label: "Wing" },
    { number: 3, label: "Flats" },
  ];

  if (loading)
    return (
      <AppShell>
        <PageHeader eyebrow="Society administration" title="Society structure" description="Loading your society workspace…" />
        <PageSkeleton rows={6} />
      </AppShell>
    );

  return (
    <AppShell>
      <div className="w-full space-y-5">
        <PageHeader
          eyebrow="Society administration"
          title="Society structure"
          description="Manage buildings, wings, flats, assignments, maintenance rates, and admin ownership."
        />
        {error && <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
        {notice && <p className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700">{notice}</p>}

        <div className="flex flex-wrap gap-2">
          {[
            ["structure", "Buildings & flats"],
            ["requests", `Assignment requests${requests.filter((r) => r.status === "pending").length > 0 ? ` (${requests.filter((r) => r.status === "pending").length})` : ""}`],
            ["rates", "Maintenance rates"],
            ["transfer", "Transfer admin"],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`rounded-[10px] px-3 py-2 text-xs font-medium ${tab === key ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "structure" && (
          <div className="space-y-5">
            <StructureSetupPanel onCompleted={load} />
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
            <section className="rounded-2xl border border-border/80 bg-card p-5">
              {/* Stepper: Building → Wing → Flats */}
              <ol className="flex flex-wrap items-center gap-2" aria-label="Society structure steps">
                {steps.map((item, index) => {
                  const state = item.number < step ? "done" : item.number === step ? "current" : "upcoming";
                  return (
                    <li key={item.number} className="flex items-center gap-2">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                          state === "current"
                            ? "bg-primary text-primary-foreground"
                            : state === "done"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "border border-border text-muted-foreground"
                        }`}
                      >
                        {item.number}
                      </span>
                      <span className={`text-xs font-medium ${state === "current" ? "text-foreground" : "text-muted-foreground"}`}>
                        {item.label}
                      </span>
                      {index < steps.length - 1 && <span className="mx-1 text-muted-foreground">→</span>}
                    </li>
                  );
                })}
              </ol>

              {step === 1 && (
                <div className="mt-5">
                  <h2 className="text-sm font-semibold">Add building</h2>
                  <p className="mt-1 text-xs text-muted-foreground">Add a building, or select an existing one to add its wings and flats.</p>
                  <div className="mt-3 flex gap-2">
                    <input
                      className={input}
                      value={buildingName}
                      onChange={(event) => setBuildingName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void addBuilding();
                      }}
                      placeholder="Building A"
                    />
                    <button className={primaryBtn} disabled={!buildingName.trim()} onClick={() => void addBuilding()}>
                      Add building
                    </button>
                  </div>
                  <div className="mt-5 space-y-2">
                    <p className="text-xs font-medium text-foreground">Existing buildings</p>
                    {hierarchy.length === 0 && <p className="text-xs text-muted-foreground">No buildings yet. Add your first building above.</p>}
                    {hierarchy.map((building) => (
                      <button
                        key={building._id}
                        type="button"
                        onClick={() => {
                          setSelectedBuilding(building._id);
                          setSelectedWing("");
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3 text-left transition hover:border-primary/40 hover:bg-muted/50"
                      >
                        <span>
                          <span className="block text-sm font-medium text-foreground">{building.name}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {building.wings.length} wing(s) · {building.wings.reduce((count, wing) => count + wing.flats.length, 0)} flat(s)
                          </span>
                        </span>
                        <StatusBadge variant={building.active ? "success" : "neutral"} size="sm">
                          {building.active ? "Active" : "Inactive"}
                        </StatusBadge>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {step === 2 && selectedBuildingObj && (
                <div className="mt-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold">Add wing</h2>
                      <p className="mt-1 text-xs text-muted-foreground">
                        for <span className="font-medium text-foreground">{selectedBuildingObj.name}</span>. Add a wing, or select an existing one to add its flats.
                      </p>
                    </div>
                    <button type="button" className={ghostBtn} onClick={changeBuilding}>
                      ← Change building
                    </button>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <input
                      className={input}
                      value={wingName}
                      onChange={(event) => setWingName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void addWing();
                      }}
                      placeholder="Wing A"
                    />
                    <button className={primaryBtn} disabled={!wingName.trim()} onClick={() => void addWing()}>
                      Add wing
                    </button>
                  </div>
                  <div className="mt-5 space-y-2">
                    <p className="text-xs font-medium text-foreground">Existing wings in {selectedBuildingObj.name}</p>
                    {buildingWings.length === 0 && <p className="text-xs text-muted-foreground">No wings yet. Add your first wing above.</p>}
                    {buildingWings.map((wing) => (
                      <button
                        key={wing._id}
                        type="button"
                        onClick={() => setSelectedWing(wing._id)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3 text-left transition hover:border-primary/40 hover:bg-muted/50"
                      >
                        <span className="text-sm font-medium text-foreground">{wing.name}</span>
                        <span className="text-xs text-muted-foreground">{wing.flats.length} flat(s)</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {step === 3 && selectedBuildingObj && selectedWingObj && (
                <div className="mt-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold">Create flats</h2>
                      <p className="mt-1 text-xs text-muted-foreground">
                        in{" "}
                        <span className="font-medium text-foreground">
                          {selectedBuildingObj.name} · {selectedWingObj.name}
                        </span>
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" className={ghostBtn} onClick={changeWing}>
                        ← Change wing
                      </button>
                      <button type="button" className={ghostBtn} onClick={changeBuilding}>
                        Change building
                      </button>
                    </div>
                  </div>

                  <label className="mt-4 block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Flat numbers (comma-separated)</span>
                    <input
                      className={input}
                      value={flatNumbers}
                      onChange={(event) => setFlatNumbers(event.target.value)}
                      placeholder="A-101, A-102, A-103"
                    />
                  </label>
                  {parsedFlatNumbers.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Flats to create">
                      <span className="text-xs text-muted-foreground">Will create:</span>
                      {parsedFlatNumbers.map((number, index) => (
                        <span key={`${number}-${index}`} className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
                          {number}
                          {effectiveBhk ? ` · ${effectiveBhk}` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                  {hasDuplicateFlatNumbers && (
                    <p className="mt-2 text-[11px] text-destructive">Duplicate flat numbers in this list — remove duplicates before creating.</p>
                  )}

                  <div className="mt-4">
                    <BhkPicker preset={bhkPreset} onPreset={setBhkPreset} custom={customBhk} onCustom={setCustomBhk} />
                  </div>

                  <button
                    className={`${primaryBtn} mt-4 w-full`}
                    disabled={parsedFlatNumbers.length === 0 || !effectiveBhk || hasDuplicateFlatNumbers}
                    onClick={() => void addFlats()}
                  >
                    Create flats
                  </button>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Comma-separated creation is atomic per request and duplicate numbers are rejected.
                  </p>

                  {selectedWingObj.flats.length > 0 && (
                    <div className="mt-5">
                      <p className="text-xs font-medium text-foreground">Flats already in {selectedWingObj.name}</p>
                      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                        {selectedWingObj.flats.map((flat) => `${flat.number} (${flat.bhkType})`).join(", ")}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-border/80 bg-card p-5">
              <h2 className="text-sm font-semibold">Current structure</h2>
              <div className="mt-4 space-y-3">
                {hierarchy.length === 0 && <p className="text-xs text-muted-foreground">No buildings yet.</p>}
                {hierarchy.map((building) => (
                  <div key={building._id} className="rounded-xl border border-border/70 p-3">
                    <div className="flex justify-between">
                      <span className="text-sm font-medium">{building.name}</span>
                      <StatusBadge variant={building.active ? "success" : "neutral"} size="sm">
                        {building.active ? "Active" : "Inactive"}
                      </StatusBadge>
                    </div>
                    {building.wings.length === 0 && <p className="mt-2 text-xs text-muted-foreground">No wings yet.</p>}
                    {building.wings.map((wing) => (
                      <div key={wing._id} className="mt-2 pl-3 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{wing.name}</span> · {wing.flats.length} flat(s)
                        {wing.flats.length > 0 && (
                          <span className="block">{wing.flats.map((flat) => `${flat.number} (${flat.bhkType})`).join(", ")}</span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>
            </div>
          </div>
        )}

        {tab === "requests" && (
          <section className="rounded-2xl border border-border/80 bg-card p-5">
            <h2 className="text-sm font-semibold">Flat assignment requests</h2>
            <p className="mt-1 text-xs text-muted-foreground">Approve or reject each resident request one by one.</p>
            <div className="mt-4 space-y-2">
              {requests.length === 0 && <p className="text-sm text-muted-foreground">No requests yet.</p>}
              {requests.map((request) => {
                const user = typeof request.userId === "object" ? request.userId : null;
                const flat = typeof request.flatId === "object" ? request.flatId : null;
                const address = [
                  flat?.buildingId?.name,
                  flat?.wingId?.name,
                  flat?.number ? `Flat ${flat.number}` : null,
                  flat?.bhkType,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <div
                    key={request._id}
                    id={`association-request-${request._id}`}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${highlightedRequestId === request._id ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border/70"}`}
                  >
                    <div>
                      <p className="text-sm font-medium">{user?.name ?? "Resident"}</p>
                      <p className="text-xs text-muted-foreground">
                        {address || "Flat"} · {request.relationship.replace("_", " ")} · {user?.email}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge variant={request.status === "approved" ? "success" : request.status === "rejected" ? "danger" : "warning"} size="sm">
                        {request.status}
                      </StatusBadge>
                      {request.status === "pending" && (
                        <>
                          <button
                            onClick={() => act(() => apiFetch(`/flat-associations/${request._id}`, { method: "PATCH", body: { action: "approve" } }), "Request approved.")}
                            className="rounded-lg bg-primary px-3 py-2 text-xs text-primary-foreground"
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => act(() => apiFetch(`/flat-associations/${request._id}`, { method: "PATCH", body: { action: "reject" } }), "Request rejected.")}
                            className="rounded-lg border border-border px-3 py-2 text-xs"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === "rates" && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-border/80 bg-card p-5">
              <h2 className="text-sm font-semibold">Maintenance rates by BHK type</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                1 RK, 1 BHK, 2 BHK and other flat types have different maintenance. Enter the monthly amount for each
                type — leave a row blank to keep its current rate — then save once.
              </p>
              <div className="mt-4 space-y-2">
                {BHK_PRESETS.map((bhkType) => {
                  const current = societyRateFor(bhkType);
                  const flatCount = flatCountByBhk[bhkType] ?? 0;
                  return (
                    <div key={bhkType} className="grid items-center gap-2 rounded-xl border border-border/70 p-3 sm:grid-cols-[140px_minmax(0,1fr)_150px]">
                      <span className="text-sm font-medium text-foreground">{bhkType}</span>
                      <span className="text-xs text-muted-foreground">
                        {current
                          ? `Current ₹${(current.amountPaise / 100).toLocaleString("en-IN")}/month`
                          : "No rate set yet"}
                        {` · ${flatCount} flat${flatCount === 1 ? "" : "s"}`}
                      </span>
                      <input
                        className={input}
                        type="number"
                        min="0"
                        value={rateInputs[bhkType] ?? ""}
                        onChange={(event) => setRateInputs((prev) => ({ ...prev, [bhkType]: event.target.value }))}
                        placeholder="Monthly ₹"
                        aria-label={`Monthly amount for ${bhkType}`}
                      />
                    </div>
                  );
                })}
              </div>
              <button className={`${primaryBtn} mt-4`} disabled={savingRates} onClick={() => void saveAllRates()}>
                {savingRates ? "Saving…" : "Save all rates"}
              </button>

              <div className="mt-6 border-t border-border/60 pt-4">
                <h3 className="text-xs font-semibold text-foreground">Custom BHK type rate</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto] sm:items-end">
                  <BhkPicker preset={rateBhkPreset} onPreset={setRateBhkPreset} custom={rateCustomBhk} onCustom={setRateCustomBhk} />
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Monthly amount (₹)</span>
                    <input className={input} value={rateAmount} onChange={(event) => setRateAmount(event.target.value)} type="number" min="0" placeholder="Monthly ₹" />
                  </label>
                  <button className={primaryBtn} disabled={!effectiveRateBhk || !rateAmount} onClick={() => void addRate()}>
                    Save rate
                  </button>
                </div>
              </div>

              <div className="mt-6 space-y-2">
                <h3 className="text-xs font-semibold text-foreground">Configured rates</h3>
                {rates.length === 0 && <p className="text-xs text-muted-foreground">No rates configured yet.</p>}
                {rates.map((rate, index) => (
                  <div key={`${rate.scope}-${rate.bhkType}-${index}`} className="flex justify-between rounded-xl border border-border/70 p-3 text-xs">
                    <span>
                      {rate.scope} · {rate.bhkType}
                    </span>
                    <span>₹{(rate.amountPaise / 100).toLocaleString("en-IN")}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-primary/25 bg-primary/[0.03] p-5">
              <h2 className="text-sm font-semibold">Send maintenance bills to everyone</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Sends one bill for the selected month to every approved flat at its own BHK rate above (1 RK / 1 BHK /
                2 BHK…). Each resident is notified with a link to their invoice. Flats already billed for this month,
                or without any rate, are skipped.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-[180px_180px_auto] sm:items-end">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">Billing month</span>
                  <input className={input} type="month" value={sendPeriod} onChange={(event) => setSendPeriod(event.target.value)} />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">Due date</span>
                  <input className={input} type="date" value={sendDueDate} onChange={(event) => setSendDueDate(event.target.value)} />
                </label>
                <button className={primaryBtn} disabled={sendingBills || !sendPeriod || !sendDueDate} onClick={() => void sendBillsToAll()}>
                  {sendingBills ? "Sending…" : "Send to all everyone"}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">Tip: keep the due date on or after today so the rates you just saved apply.</p>
            </section>
          </div>
        )}

        {tab === "transfer" && (
          <section className="max-w-2xl rounded-2xl border border-border/80 bg-card p-5">
            <h2 className="text-sm font-semibold">Transfer admin ownership</h2>
            <p className="mt-2 text-xs text-muted-foreground">
              The current admin loses admin privileges immediately. The transfer leaves exactly one active society admin.
            </p>
            <select className={`${input} mt-4`} value={toUserId} onChange={(event) => setToUserId(event.target.value)}>
              <option value="">Choose an active member</option>
              {members
                .filter((member) => member.role === "resident")
                .map((member) => (
                  <option key={member._id} value={member._id}>
                    {member.name} · {member.email}
                  </option>
                ))}
            </select>
            <button
              disabled={!toUserId}
              onClick={() => {
                if (window.confirm("Transfer Society Admin ownership? This cannot be undone from this screen.")) void transfer();
              }}
              className="mt-3 rounded-[10px] bg-primary px-4 py-2 text-xs text-primary-foreground disabled:opacity-50"
            >
              Transfer Society Admin Role
            </button>
          </section>
        )}
      </div>
    </AppShell>
  );
}
