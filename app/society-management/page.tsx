"use client";

import { useEffect, useState } from "react";
import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { PageSkeleton } from "@/app/components/ui/LoadingSkeleton";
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

const BHK_PRESETS = ["1 BHK", "2 BHK", "3 BHK", "4 BHK", "5 BHK"] as const;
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
  const [rateBhkPreset, setRateBhkPreset] = useState<string>("2 BHK");
  const [rateCustomBhk, setRateCustomBhk] = useState("");
  const [rateAmount, setRateAmount] = useState("");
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

  // The loader intentionally runs once for the active society on mount.
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, []);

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
            ["requests", "Assignment requests"],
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
                  <div key={request._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-3">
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
          <section className="rounded-2xl border border-border/80 bg-card p-5">
            <h2 className="text-sm font-semibold">Society-level BHK maintenance</h2>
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
            <div className="mt-5 space-y-2">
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
