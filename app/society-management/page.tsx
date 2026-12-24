"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { PageSkeleton } from "@/app/components/ui/LoadingSkeleton";
import StructureSetupPanel from "@/app/components/society/StructureSetupPanel";
import { apiFetch } from "@/app/lib/api";
import MaintenanceRateSelector, { type MaintenanceRateSelection, type MaintenanceRule } from "@/app/components/society/MaintenanceRateSelector";

type Flat = {
  _id: string;
  number: string;
  bhkType: string;
  status: string;
  carpetArea?: number | null;
  builtupArea?: number | null;
  occupancyStatus?: string;
  parkingAvailable?: boolean;
  parkingSlots?: number;
  parkingType?: string | null;
};
type Wing = { _id: string; name: string; flats: Flat[] };
type Building = { _id: string; name: string; active: boolean; wings: Wing[] };
type Association = {
  _id: string;
  status: string;
  relationship: string;
  userId: { name: string; email: string } | string;
  flatId:
    | { _id: string; number: string; bhkType?: string; carpetArea?: number | null; builtupArea?: number | null; occupancyStatus?: string; parkingAvailable?: boolean; parkingSlots?: number; parkingType?: string | null; buildingId?: { name: string }; wingId?: { name: string } }
    | string;
};
type Rate = { _id?: string; scope: string; scopeId?: string | null; bhkType: string; amountPaise: number; calculationType?: "fixed" | "per_sqft"; areaBasis?: "carpet" | "builtup"; parkingChargePerSlotPaise?: number; rentalSurchargePercent?: number; effectiveFrom: string };
type PricingRule = { _id?: string; name?: string; priority?: number; enabled?: boolean; amountMode?: "fixed" | "per_sqft"; baseAmountPaise?: number; perSqftRatePaise?: number; additionalChargePaise?: number; conditions?: { flatType?: string | string[] | "any" | null; areaBasis?: "carpet" | "builtup" | null; areaMin?: number | null; areaMax?: number | null; parkingAvailable?: boolean | "any" | null; occupancy?: string | null } };
type PricingVersion = { _id?: string; name?: string; description?: string; effectiveFrom?: string; effectiveTo?: string | null; rules?: PricingRule[]; parkingCharges?: unknown[]; rentalSurcharge?: Record<string, unknown>; defaultRuleId?: string | null };
type PricingPlanDetail = { plan: { _id: string; name: string; description?: string; effectiveFrom?: string; effectiveTo?: string | null }; currentVersion?: PricingVersion | null; activeVersion?: PricingVersion | null; draftVersion?: PricingVersion | null };
type PricingMutationResponse = { plan: PricingPlanDetail };
type GeneratedFlatBill = { billId: string; flat: string; amountPaise: number };
type QuickRuleForm = {
  name: string;
  bhkType: string;
  areaBasis: "carpet" | "builtup";
  areaMin: string;
  areaMax: string;
  parking: "any" | "yes" | "no";
  occupancy: "any" | "owner_occupied" | "rented" | "vacant";
  amountMode: "fixed" | "per_sqft";
  amount: string;
  additionalCharge: string;
  rentalPercent: string;
};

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
  const [flatCarpetArea, setFlatCarpetArea] = useState("");
  const [flatBuiltupArea, setFlatBuiltupArea] = useState("");
  const [flatOccupancy, setFlatOccupancy] = useState("unknown");
  const [flatParkingAvailable, setFlatParkingAvailable] = useState(false);
  const [flatParkingSlots, setFlatParkingSlots] = useState("0");
  const [flatParkingType, setFlatParkingType] = useState("open");
  const [flatMaintenanceEnabled, setFlatMaintenanceEnabled] = useState(false);
  const [flatMaintenanceType, setFlatMaintenanceType] = useState<"fixed" | "per_sqft">("fixed");
  const [flatMaintenanceAreaBasis, setFlatMaintenanceAreaBasis] = useState<"carpet" | "builtup">("carpet");
  const [flatMaintenanceAmount, setFlatMaintenanceAmount] = useState("");
  const [flatMaintenanceParkingCharge, setFlatMaintenanceParkingCharge] = useState("");
  const [flatMaintenanceRentalPercent, setFlatMaintenanceRentalPercent] = useState("10");

  const [rates, setRates] = useState<Rate[]>([]);
  const [pricingRules, setPricingRules] = useState<PricingRule[]>([]);
  const [rateInputs, setRateInputs] = useState<Record<string, string>>({});
  const [savingRates, setSavingRates] = useState(false);
  const [rateBhkPreset, setRateBhkPreset] = useState<string>("2 BHK");
  const [rateCustomBhk, setRateCustomBhk] = useState("");
  const [rateAmount, setRateAmount] = useState("");
  const [editingSocietyRateId, setEditingSocietyRateId] = useState<string | null>(null);
  const [flatRateEditor, setFlatRateEditor] = useState<Flat | null>(null);
  const [flatRateConfiguration, setFlatRateConfiguration] = useState<Rate | null>(null);
  const [flatRateAmount, setFlatRateAmount] = useState("");
  const [flatRateType, setFlatRateType] = useState<"fixed" | "per_sqft">("fixed");
  const [flatRateAreaBasis, setFlatRateAreaBasis] = useState<"carpet" | "builtup">("carpet");
  const [flatRateParkingCharge, setFlatRateParkingCharge] = useState("");
  const [flatRateRentalPercent, setFlatRateRentalPercent] = useState("10");
  const [savingFlatRate, setSavingFlatRate] = useState(false);
  const [sendPeriod, setSendPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [sendDueDate, setSendDueDate] = useState(() => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [sendingBills, setSendingBills] = useState(false);
  const [generatedBills, setGeneratedBills] = useState<GeneratedFlatBill[]>([]);
  const [maintenancePricingMode, setMaintenancePricingMode] = useState<"rules" | "bhk">("rules");
  const [hasActivePricingPlan, setHasActivePricingPlan] = useState(false);
  const [activePricingPlanId, setActivePricingPlanId] = useState("");
  const [quickRule, setQuickRule] = useState<QuickRuleForm>({ name: "", bhkType: "2 BHK", areaBasis: "carpet", areaMin: "", areaMax: "", parking: "any", occupancy: "any", amountMode: "fixed", amount: "", additionalCharge: "0", rentalPercent: "0" });
  const [savingQuickRule, setSavingQuickRule] = useState(false);
  const [editingPricingRuleId, setEditingPricingRuleId] = useState<string | null>(null);
  const [toUserId, setToUserId] = useState("");

  async function load() {
    try {
      const [structure, association, memberData, config, pricing] = await Promise.all([
        apiFetch<{ hierarchy: Building[] }>("/society-structure"),
        apiFetch<{ associations: Association[] }>("/flat-associations"),
        apiFetch<{ members: Array<{ _id: string; name: string; email: string; role: string }> }>("/societies/members"),
        apiFetch<{ configurations: Rate[] }>("/maintenance-config"),
        apiFetch<{ plans: Array<{ _id: string; status: string }> }>("/admin/maintenance/pricing").catch(() => ({ plans: [] })),
      ]);
      setHierarchy(structure.hierarchy);
      setRequests(association.associations);
      setMembers(memberData.members);
      setRates(config.configurations);
      const activePlan = pricing.plans.find((plan) => plan.status === "active");
      setHasActivePricingPlan(Boolean(activePlan));
      setActivePricingPlanId(activePlan?._id ?? "");
      if (activePlan?._id) {
        try {
          const detail = await apiFetch<{ activeVersion?: { rules?: PricingRule[] }; currentVersion?: { rules?: PricingRule[] } }>(`/admin/maintenance/pricing/${activePlan._id}`);
          setPricingRules(detail.activeVersion?.rules ?? detail.currentVersion?.rules ?? []);
        } catch {
          setPricingRules([]);
        }
      } else {
        setPricingRules([]);
      }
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
      if (tabParam && ["structure", "requests", "rates"].includes(tabParam)) setTab(tabParam);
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
    const carpetArea = flatCarpetArea.trim() ? Number(flatCarpetArea) : null;
    const builtupArea = flatBuiltupArea.trim() ? Number(flatBuiltupArea) : null;
    if (carpetArea !== null && (!Number.isFinite(carpetArea) || carpetArea < 0)) {
      setError("Enter a valid carpet area or leave it empty.");
      return;
    }
    if (builtupArea !== null && (!Number.isFinite(builtupArea) || builtupArea < 0)) {
      setError("Enter a valid built-up area or leave it empty.");
      return;
    }
    if (flatMaintenanceEnabled) {
      if (!flatMaintenanceAmount || Number(flatMaintenanceAmount) < 0) {
        setError("Enter a valid maintenance amount or per-square-foot rate.");
        return;
      }
      const selectedArea = flatMaintenanceAreaBasis === "builtup" ? builtupArea : carpetArea;
      if (flatMaintenanceType === "per_sqft" && selectedArea === null) {
        setError(`Enter the ${flatMaintenanceAreaBasis} area before using per-square-foot maintenance.`);
        return;
      }
      if (Number(flatMaintenanceRentalPercent) < 0 || Number(flatMaintenanceRentalPercent) > 100) {
        setError("Rental surcharge must be between 0 and 100%.");
        return;
      }
    }
    const flats = parsedFlatNumbers.map((number) => ({
      number,
      bhkType: effectiveBhk,
      carpetArea,
      builtupArea,
      occupancyStatus: flatOccupancy,
      parkingAvailable: flatParkingAvailable,
      parkingSlots: flatParkingAvailable ? Math.max(0, Number(flatParkingSlots) || 0) : 0,
      parkingType: flatParkingAvailable ? flatParkingType : null,
    }));
    const maintenance = flatMaintenanceEnabled
      ? {
          enabled: true,
          calculationType: flatMaintenanceType,
          areaBasis: flatMaintenanceAreaBasis,
          amount: Number(flatMaintenanceAmount),
          parkingChargePerSlot: Number(flatMaintenanceParkingCharge || 0),
          rentalSurchargePercent: Number(flatMaintenanceRentalPercent || 0),
        }
      : undefined;
    const result = await act(
      () => apiFetch(`/society-structure/wings/${selectedWing}/flats`, { method: "POST", body: { flats, maintenance } }),
      "Flat(s) added.",
    );
    if (result !== undefined) {
      setFlatNumbers("");
      setFlatCarpetArea("");
      setFlatBuiltupArea("");
      setFlatOccupancy("unknown");
      setFlatParkingAvailable(false);
      setFlatParkingSlots("0");
      setFlatParkingType("open");
      setFlatMaintenanceEnabled(false);
      setFlatMaintenanceType("fixed");
      setFlatMaintenanceAreaBasis("carpet");
      setFlatMaintenanceAmount("");
      setFlatMaintenanceParkingCharge("");
      setFlatMaintenanceRentalPercent("10");
    }
  }

  function transfer() {
    return act(
      () => apiFetch("/society-admin-transfer", { method: "POST", body: { toUserId } }),
      "Society admin transferred.",
    ).then(() => setToUserId(""));
  }

  function editSocietyRate(rate: Rate) {
    const preset = BHK_PRESETS.find((option) => option === rate.bhkType);
    setEditingSocietyRateId(rate._id ?? null);
    setRateBhkPreset(preset ?? CUSTOM_BHK);
    setRateCustomBhk(preset ? "" : rate.bhkType);
    setRateAmount(String(rate.amountPaise / 100));
    setError("");
    setNotice("");
  }

  async function addRate() {
    if (!effectiveRateBhk) {
      setError("Choose a BHK type or enter a custom BHK type.");
      return;
    }
    const endpoint = editingSocietyRateId
      ? `/maintenance-config/${editingSocietyRateId}`
      : "/maintenance-config";
    const result = await act(
      () =>
        apiFetch(endpoint, {
          method: editingSocietyRateId ? "PATCH" : "POST",
          body: {
            ...(editingSocietyRateId ? {} : { scope: "society" }),
            bhkType: effectiveRateBhk,
            amount: Number(rateAmount),
            effectiveFrom: new Date().toISOString(),
          },
        }),
      editingSocietyRateId ? "Maintenance rate updated." : "Maintenance rate saved.",
    );
    if (result !== undefined) {
      setRateAmount("");
      setRateCustomBhk("");
      setRateBhkPreset("2 BHK");
      setEditingSocietyRateId(null);
    }
  }

  function openFlatRateEditor(flat: Flat) {
    const current = rates.find((rate) => rate.scope === "flat" && rate.scopeId === flat._id);
    setFlatRateEditor(flat);
    setFlatRateConfiguration(current ?? null);
    setFlatRateAmount(current ? String(current.amountPaise / 100) : "");
    setFlatRateType(current?.calculationType ?? "fixed");
    setFlatRateAreaBasis(current?.areaBasis ?? "carpet");
    setFlatRateParkingCharge(current?.parkingChargePerSlotPaise != null ? String(current.parkingChargePerSlotPaise / 100) : "");
    setFlatRateRentalPercent(current?.rentalSurchargePercent != null ? String(current.rentalSurchargePercent) : "10");
    setError("");
    setNotice("");
  }

  async function saveFlatRate() {
    if (!flatRateEditor || !flatRateAmount || Number(flatRateAmount) < 0) {
      setError("Enter a valid maintenance amount or rate.");
      return;
    }
    if (flatRateType === "per_sqft") {
      const area = flatRateAreaBasis === "builtup" ? flatRateEditor.builtupArea : flatRateEditor.carpetArea;
      if (area == null) {
        setError(`Add the ${flatRateAreaBasis} area for Flat ${flatRateEditor.number} before saving a per-square-foot rate.`);
        return;
      }
    }
    if (Number(flatRateRentalPercent) < 0 || Number(flatRateRentalPercent) > 100 || Number(flatRateParkingCharge || 0) < 0) {
      setError("Enter valid parking and rental surcharge values.");
      return;
    }
    setSavingFlatRate(true);
    setError("");
    setNotice("");
    try {
      await apiFetch(
        flatRateConfiguration?._id ? `/maintenance-config/${flatRateConfiguration._id}` : "/maintenance-config",
        {
        method: flatRateConfiguration?._id ? "PATCH" : "POST",
        body: {
          ...(flatRateConfiguration?._id ? {} : { scope: "flat", scopeId: flatRateEditor._id }),
          bhkType: flatRateEditor.bhkType,
          amount: Number(flatRateAmount),
          calculationType: flatRateType,
          areaBasis: flatRateAreaBasis,
          parkingChargePerSlot: Number(flatRateParkingCharge || 0),
          rentalSurchargePercent: Number(flatRateRentalPercent || 0),
          effectiveFrom: new Date().toISOString(),
        },
        },
      );
      setNotice(`Maintenance ${flatRateConfiguration?._id ? "updated" : "saved"} for Flat ${flatRateEditor.number}.`);
      setFlatRateEditor(null);
      setFlatRateConfiguration(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save flat maintenance.");
    } finally {
      setSavingFlatRate(false);
    }
  }

  async function deleteMaintenanceConfiguration(rate: Rate, label: string) {
    if (!rate._id || !window.confirm(`Delete maintenance for ${label}? Existing bills will remain unchanged.`)) return;
    const result = await act(
      () => apiFetch(`/maintenance-config/${rate._id}`, { method: "DELETE" }),
      `Maintenance deleted for ${label}.`,
    );
    if (result !== undefined) {
      if (flatRateConfiguration?._id === rate._id) {
        setFlatRateEditor(null);
        setFlatRateConfiguration(null);
      }
      if (editingSocietyRateId === rate._id) {
        setEditingSocietyRateId(null);
        setRateAmount("");
      }
    }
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

  function selectMaintenanceRate(selection: MaintenanceRateSelection) {
    setEditingPricingRuleId(null);
    setQuickRule((current) => ({
      ...current,
      name: `${selection.propertyType} ${selection.area.toLocaleString("en-IN")} sq. ft. ${selection.parking === "yes" ? "with parking" : "without parking"}`,
      bhkType: selection.propertyType,
      areaBasis: selection.areaBasis,
      areaMin: String(selection.area),
      areaMax: String(selection.area),
      parking: selection.parking,
    }));
    setNotice("Combination selected. Enter the amount below and save the maintenance rule.");
  }

  function editPricingRule(rule: MaintenanceRule, selection: MaintenanceRateSelection) {
    const conditions = rule.conditions ?? {};
    const flatType = Array.isArray(conditions.flatType)
      ? conditions.flatType.join(", ")
      : conditions.flatType && conditions.flatType !== "any"
        ? conditions.flatType
        : selection.propertyType;
    const amountPaise = rule.amountMode === "per_sqft" ? rule.perSqftRatePaise ?? 0 : rule.baseAmountPaise ?? 0;
    setEditingPricingRuleId(rule._id ?? null);
    setTab("rates");
    setQuickRule({
      name: rule.name ?? `${selection.propertyType} ${selection.area} sq. ft. rate`,
      bhkType: flatType,
      areaBasis: conditions.areaBasis === "builtup" ? "builtup" : selection.areaBasis,
      areaMin: conditions.areaMin == null ? "" : String(conditions.areaMin),
      areaMax: conditions.areaMax == null ? "" : String(conditions.areaMax),
      parking: conditions.parkingAvailable === true ? "yes" : conditions.parkingAvailable === false ? "no" : selection.parking,
      occupancy: conditions.occupancy === "owner_occupied" || conditions.occupancy === "rented" || conditions.occupancy === "vacant" ? conditions.occupancy : "any",
      amountMode: rule.amountMode === "per_sqft" ? "per_sqft" : "fixed",
      amount: String(amountPaise / 100),
      additionalCharge: String((rule.additionalChargePaise ?? 0) / 100),
      rentalPercent: quickRule.rentalPercent,
    });
    setError("");
    setNotice("Edit the selected area and parking rate below, then save the update.");
    window.setTimeout(() => {
      document.getElementById("maintenance-rule-editor")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 0);
  }

  async function deletePricingRule(rule: MaintenanceRule, selection: MaintenanceRateSelection) {
    if (!activePricingPlanId || !rule._id || !window.confirm(`Delete the ${selection.propertyType} ${selection.area} sq. ft. ${selection.parking === "yes" ? "with parking" : "without parking"} rate?`)) return;
    setSavingQuickRule(true);
    setError("");
    setNotice("");
    try {
      const result = await apiFetch<{ versionId?: string }>(`/admin/maintenance/pricing/${activePricingPlanId}/rules/${rule._id}`, { method: "DELETE" });
      if (result.versionId) {
        await apiFetch(`/admin/maintenance/pricing/${activePricingPlanId}/activate`, { method: "POST", body: { versionId: result.versionId } });
      }
      setEditingPricingRuleId(null);
      setNotice("Maintenance rate deleted.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete the maintenance rate.");
    } finally {
      setSavingQuickRule(false);
    }
  }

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

  async function saveQuickPricingRule() {
    const amount = Number(quickRule.amount);
    const areaMin = quickRule.areaMin.trim() ? Number(quickRule.areaMin) : null;
    const areaMax = quickRule.areaMax.trim() ? Number(quickRule.areaMax) : null;
    const rentalPercent = Number(quickRule.rentalPercent || 0);
    if (!quickRule.name.trim() || !quickRule.bhkType.trim()) {
      setError("Enter a rule name and BHK/RK type.");
      return;
    }
    if (!Number.isFinite(amount) || amount < 0 || (areaMin !== null && (!Number.isFinite(areaMin) || areaMin < 0)) || (areaMax !== null && (!Number.isFinite(areaMax) || areaMax < 0)) || (areaMin !== null && areaMax !== null && areaMin > areaMax)) {
      setError("Enter a valid amount and area range.");
      return;
    }
    if (!Number.isFinite(rentalPercent) || rentalPercent < 0 || rentalPercent > 100) {
      setError("Rental surcharge must be between 0 and 100%.");
      return;
    }
    const effectiveFrom = new Date().toISOString().slice(0, 10);
    const flatTypes = quickRule.bhkType
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    const rule = {
      name: quickRule.name.trim(),
      description: "Created from Society Management maintenance rules",
      priority: 0,
      enabled: true,
      effectiveFrom,
      effectiveTo: null,
      conditions: {
        flatType: flatTypes.length > 1 ? flatTypes : flatTypes[0] || "any",
        areaBasis: quickRule.areaBasis,
        areaMin,
        areaMax,
        parkingAvailable: quickRule.parking === "any" ? "any" : quickRule.parking === "yes",
        occupancy: quickRule.occupancy === "any" ? "any" : quickRule.occupancy,
      },
      amountMode: quickRule.amountMode,
      baseAmountPaise: quickRule.amountMode === "fixed" ? Math.round(amount * 100) : 0,
      perSqftRatePaise: quickRule.amountMode === "per_sqft" ? Math.round(amount * 100) : 0,
      additionalChargePaise: Math.round(Number(quickRule.additionalCharge || 0) * 100),
      isDefault: false,
    };
    setSavingQuickRule(true);
    setError("");
    setNotice("");
    try {
      if (!activePricingPlanId) {
        const created = await apiFetch<PricingMutationResponse>("/admin/maintenance/pricing", {
          method: "POST",
          body: {
            name: "Society maintenance rules",
            description: "Rule-based maintenance by BHK, area, parking and occupancy.",
            effectiveFrom,
            effectiveTo: null,
            version: {
              name: "Society maintenance rules",
              description: "Rule-based maintenance by BHK, area, parking and occupancy.",
              effectiveFrom,
              effectiveTo: null,
              rules: [rule],
              parkingCharges: [],
              rentalSurcharge: {
                enabled: rentalPercent > 0,
                mode: "percentage",
                percent: rentalPercent,
                fixedPaise: 0,
                basis: "base",
                effectiveFrom,
                effectiveTo: null,
              },
              defaultRuleId: null,
            },
          },
        });
        const planId = created.plan.plan._id;
        const versionId = created.plan.draftVersion?._id ?? created.plan.currentVersion?._id;
        await apiFetch(`/admin/maintenance/pricing/${planId}/activate`, { method: "POST", body: versionId ? { versionId } : {} });
      } else {
        const endpoint = editingPricingRuleId
          ? `/admin/maintenance/pricing/${activePricingPlanId}/rules/${editingPricingRuleId}`
          : `/admin/maintenance/pricing/${activePricingPlanId}/rules`;
        const result = await apiFetch<{ versionId?: string }>(endpoint, {
          method: editingPricingRuleId ? "PATCH" : "POST",
          body: rule,
        });
        if (result.versionId) {
          await apiFetch(`/admin/maintenance/pricing/${activePricingPlanId}/activate`, { method: "POST", body: { versionId: result.versionId } });
        }
      }
      setNotice(`${quickRule.name.trim()} ${editingPricingRuleId ? "updated" : "saved and activated"}.`);
      setEditingPricingRuleId(null);
      setQuickRule({ name: "", bhkType: "2 BHK", areaBasis: "carpet", areaMin: "", areaMax: "", parking: "any", occupancy: "any", amountMode: "fixed", amount: "", additionalCharge: "0", rentalPercent: "0" });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the maintenance rule.");
    } finally {
      setSavingQuickRule(false);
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
    if (maintenancePricingMode === "rules" && !hasActivePricingPlan) {
      setError("Create and activate a pricing plan before using area/rule-based maintenance.");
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
      const result = await apiFetch<{ created: GeneratedFlatBill[]; skipped: string[] }>("/billing/generate-flats", {
        method: "POST",
        body: {
          billingPeriod: sendPeriod,
          dueDate: sendDueDate,
          reason: `Maintenance for ${sendPeriod}`,
          usePricing: maintenancePricingMode === "rules",
        },
      });
      const createdCount = result.created?.length ?? 0;
      const skipped = result.skipped ?? [];
      setGeneratedBills(result.created ?? []);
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
        <PageHeader eyebrow="Society workspace" title="Society structure" description="Loading your society workspace…" />
        <PageSkeleton rows={6} />
      </AppShell>
    );

  return (
    <AppShell>
      <div className="w-full space-y-5">
        <PageHeader
          eyebrow="Society workspace"
          title="Society structure"
          description="Manage buildings, wings, flats, assignments, and maintenance rates for your role."
        />
        {error && <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
        {notice && <p className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700">{notice}</p>}

        <div className="flex flex-wrap gap-2">
          {[
            ["structure", "Buildings & flats"],
            ["requests", `Assignment requests${requests.filter((r) => r.status === "pending").length > 0 ? ` (${requests.filter((r) => r.status === "pending").length})` : ""}`],
            ["rates", "Maintenance rates"],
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

                  <div className="mt-4 rounded-xl border border-border/70 bg-muted/20 p-3">
                    <div className="mb-2">
                      <p className="text-xs font-semibold text-foreground">Flat details for maintenance pricing</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        These values are used by area, parking and occupancy-based rules. Bulk-created flats receive the same values.
                      </p>
                      <Link href="/admin/maintenance/pricing" className="mt-1 inline-flex text-[11px] font-medium text-primary underline underline-offset-2">
                        Need different rates for small/large areas, parking or rented flats? Configure pricing rules
                      </Link>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="block text-xs font-medium text-foreground">
                        Carpet area (sq ft)
                        <input className={`${input} mt-1`} type="number" min="0" step="0.01" value={flatCarpetArea} onChange={(event) => setFlatCarpetArea(event.target.value)} placeholder="Optional" />
                      </label>
                      <label className="block text-xs font-medium text-foreground">
                        Built-up area (sq ft)
                        <input className={`${input} mt-1`} type="number" min="0" step="0.01" value={flatBuiltupArea} onChange={(event) => setFlatBuiltupArea(event.target.value)} placeholder="Optional" />
                      </label>
                      <label className="block text-xs font-medium text-foreground">
                        Occupancy
                        <select className={`${input} mt-1`} value={flatOccupancy} onChange={(event) => setFlatOccupancy(event.target.value)}>
                          <option value="unknown">Not specified</option>
                          <option value="owner_occupied">Owner occupied</option>
                          <option value="rented">Rented</option>
                          <option value="vacant">Vacant</option>
                        </select>
                      </label>
                      <label className="flex h-10 items-center gap-2 self-end rounded-[10px] border border-input bg-card px-3 text-xs font-medium text-foreground">
                        <input type="checkbox" checked={flatParkingAvailable} onChange={(event) => setFlatParkingAvailable(event.target.checked)} className="h-3.5 w-3.5 accent-primary" />
                        Parking available
                      </label>
                    </div>
                    {flatParkingAvailable && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-medium text-foreground">
                          Parking slots
                          <input className={`${input} mt-1`} type="number" min="1" step="1" value={flatParkingSlots} onChange={(event) => setFlatParkingSlots(event.target.value)} />
                        </label>
                        <label className="block text-xs font-medium text-foreground">
                          Parking type
                          <select className={`${input} mt-1`} value={flatParkingType} onChange={(event) => setFlatParkingType(event.target.value)}>
                            <option value="open">Open</option>
                            <option value="covered">Covered</option>
                            <option value="stilt">Stilt</option>
                            <option value="basement">Basement</option>
                            <option value="secured">Secured</option>
                            <option value="other">Other</option>
                          </select>
                        </label>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 rounded-xl border border-primary/25 bg-primary/[0.04] p-3">
                    <label className="flex items-start gap-2 text-xs font-semibold text-foreground">
                      <input type="checkbox" checked={flatMaintenanceEnabled} onChange={(event) => setFlatMaintenanceEnabled(event.target.checked)} className="mt-0.5 h-3.5 w-3.5 accent-primary" />
                      Add maintenance settings for these flats now
                    </label>
                    <p className="mt-1 pl-5 text-[11px] text-muted-foreground">The same maintenance setup will be saved for every flat number entered above. You can edit a single flat later.</p>
                    {flatMaintenanceEnabled && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <label className="block text-xs font-medium text-foreground">
                          Calculation method
                          <select className={`${input} mt-1`} value={flatMaintenanceType} onChange={(event) => setFlatMaintenanceType(event.target.value as "fixed" | "per_sqft")}>
                            <option value="fixed">Fixed monthly amount</option>
                            <option value="per_sqft">Per square foot</option>
                          </select>
                        </label>
                        {flatMaintenanceType === "per_sqft" && (
                          <label className="block text-xs font-medium text-foreground">
                            Area basis
                            <select className={`${input} mt-1`} value={flatMaintenanceAreaBasis} onChange={(event) => setFlatMaintenanceAreaBasis(event.target.value as "carpet" | "builtup")}>
                              <option value="carpet">Carpet area</option>
                              <option value="builtup">Built-up area</option>
                            </select>
                          </label>
                        )}
                        <label className="block text-xs font-medium text-foreground">
                          {flatMaintenanceType === "per_sqft" ? "Rate (₹ / sq ft)" : "Monthly amount (₹)"}
                          <input className={`${input} mt-1`} type="number" min="0" step="0.01" value={flatMaintenanceAmount} onChange={(event) => setFlatMaintenanceAmount(event.target.value)} placeholder="Enter amount" />
                        </label>
                        <label className="block text-xs font-medium text-foreground">
                          Parking charge / slot (₹)
                          <input className={`${input} mt-1`} type="number" min="0" step="0.01" value={flatMaintenanceParkingCharge} onChange={(event) => setFlatMaintenanceParkingCharge(event.target.value)} placeholder="0" />
                        </label>
                        <label className="block text-xs font-medium text-foreground">
                          Rented surcharge (%)
                          <input className={`${input} mt-1`} type="number" min="0" max="100" step="0.01" value={flatMaintenanceRentalPercent} onChange={(event) => setFlatMaintenanceRentalPercent(event.target.value)} />
                        </label>
                      </div>
                    )}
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
                          <div className="mt-2 space-y-1.5">
                            {wing.flats.map((flat) => (
                              <div key={flat._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-2.5 py-2">
                                <span className="text-foreground">{flat.number} ({flat.bhkType}){flat.carpetArea != null ? ` · ${flat.carpetArea} sq ft` : ""}</span>
                                <button type="button" onClick={() => openFlatRateEditor(flat)} className="rounded-md border border-primary/30 px-2 py-1 text-[10px] font-medium text-primary hover:bg-primary/10">
                                  {rates.some((rate) => rate.scope === "flat" && rate.scopeId === flat._id) ? "Edit maintenance" : "Set maintenance"}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>

            {flatRateEditor && (
              <section className="mt-5 rounded-2xl border border-primary/30 bg-card p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold">Set maintenance for Flat {flatRateEditor.number}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">{flatRateEditor.bhkType} · configure a fixed monthly amount or an area-based rate for this flat only.</p>
                  </div>
                  <button type="button" onClick={() => { setFlatRateEditor(null); setFlatRateConfiguration(null); }} className={ghostBtn}>Close</button>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block text-xs font-medium text-foreground">
                    Calculation
                    <select className={`${input} mt-1`} value={flatRateType} onChange={(event) => setFlatRateType(event.target.value as "fixed" | "per_sqft")}>
                      <option value="fixed">Fixed monthly amount</option>
                      <option value="per_sqft">Per square foot</option>
                    </select>
                  </label>
                  {flatRateType === "per_sqft" && (
                    <label className="block text-xs font-medium text-foreground">
                      Area source
                      <select className={`${input} mt-1`} value={flatRateAreaBasis} onChange={(event) => setFlatRateAreaBasis(event.target.value as "carpet" | "builtup")}>
                        <option value="carpet">Carpet area ({flatRateEditor.carpetArea ?? "not set"} sq ft)</option>
                        <option value="builtup">Built-up area ({flatRateEditor.builtupArea ?? "not set"} sq ft)</option>
                      </select>
                    </label>
                  )}
                  <label className="block text-xs font-medium text-foreground">
                    {flatRateType === "per_sqft" ? "Rate (₹ / sq ft)" : "Monthly amount (₹)"}
                    <input className={`${input} mt-1`} type="number" min="0" step="0.01" value={flatRateAmount} onChange={(event) => setFlatRateAmount(event.target.value)} placeholder="Enter amount" />
                  </label>
                  <label className="block text-xs font-medium text-foreground">
                    Parking charge / slot (₹)
                    <input className={`${input} mt-1`} type="number" min="0" step="0.01" value={flatRateParkingCharge} onChange={(event) => setFlatRateParkingCharge(event.target.value)} placeholder="0" />
                  </label>
                  <label className="block text-xs font-medium text-foreground">
                    Rented surcharge (%)
                    <input className={`${input} mt-1`} type="number" min="0" max="100" step="0.01" value={flatRateRentalPercent} onChange={(event) => setFlatRateRentalPercent(event.target.value)} />
                  </label>
                </div>
                {flatRateType === "per_sqft" && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Estimated monthly maintenance: ₹{(((flatRateAreaBasis === "builtup" ? flatRateEditor.builtupArea : flatRateEditor.carpetArea) ?? 0) * (Number(flatRateAmount) || 0)).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {flatRateConfiguration?._id && (
                    <button
                      type="button"
                      onClick={() => void deleteMaintenanceConfiguration(flatRateConfiguration, `Flat ${flatRateEditor.number}`)}
                      disabled={savingFlatRate || loading}
                      className="h-10 rounded-[10px] border border-destructive/30 px-4 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
                    >
                      Delete maintenance
                    </button>
                  )}
                  <button type="button" onClick={() => void saveFlatRate()} disabled={savingFlatRate || loading} className={primaryBtn}>
                  {savingFlatRate ? "Saving…" : flatRateConfiguration?._id ? "Update flat maintenance" : "Save flat maintenance"}
                  </button>
                </div>
              </section>
            )}
            </div>
          </div>
        )}

        {tab === "requests" && (
          <section className="rounded-2xl border border-border/80 bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Flat assignment requests</h2>
              <Link href="/society-management?tab=rates" className="rounded-lg border border-primary/30 px-3 py-2 text-[11px] font-medium text-primary hover:bg-primary/10">
                Maintenance rules & bills
              </Link>
            </div>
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
                const flatForEditing: Flat | null = flat && flat._id
                  ? { ...flat, bhkType: flat.bhkType ?? "2 BHK", status: "occupied" }
                  : null;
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
                      {request.status === "approved" && flatForEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            setTab("structure");
                            openFlatRateEditor(flatForEditing);
                          }}
                          className="rounded-lg border border-primary/30 px-3 py-2 text-xs text-primary hover:bg-primary/10"
                        >
                          Set maintenance
                        </button>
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
              <div className="mb-5 rounded-xl border border-primary/20 bg-primary/[0.04] p-3">
                <label className="block text-xs font-semibold text-foreground">
                  Billing source
                  <select className={`${input} mt-2`} value={maintenancePricingMode} onChange={(event) => setMaintenancePricingMode(event.target.value as "rules" | "bhk")}>
                    <option value="rules">Active flat rules — BHK, area, parking and occupancy</option>
                    <option value="bhk">Legacy BHK monthly rates</option>
                  </select>
                </label>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {maintenancePricingMode === "rules"
                    ? hasActivePricingPlan
                      ? "Each flat uses its saved details; an individual flat maintenance setting overrides the society plan."
                      : "No active pricing plan is available. Create one from Pricing Rules before sending bills."
                    : "Each flat uses the configured BHK amount, with the legacy rate as fallback."}
                </p>
                <Link href="/admin/maintenance/pricing" className="mt-2 inline-flex text-[11px] font-medium text-primary underline underline-offset-2">
                  Configure area-based pricing rules
                </Link>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-border/60 bg-card px-3 py-2 text-[11px] text-muted-foreground"><span className="font-medium text-foreground">BHK/RK</span><br />Different rates per flat type</div>
                  <div className="rounded-lg border border-border/60 bg-card px-3 py-2 text-[11px] text-muted-foreground"><span className="font-medium text-foreground">Area slabs</span><br />Small, medium and large flats</div>
                  <div className="rounded-lg border border-border/60 bg-card px-3 py-2 text-[11px] text-muted-foreground"><span className="font-medium text-foreground">Parking</span><br />With/without parking and slots</div>
                  <div className="rounded-lg border border-border/60 bg-card px-3 py-2 text-[11px] text-muted-foreground"><span className="font-medium text-foreground">Rented flats</span><br />Optional percentage surcharge</div>
                </div>
              </div>
              <MaintenanceRateSelector
                flats={hierarchy.flatMap((building) => building.wings.flatMap((wing) => wing.flats))}
                propertyTypes={[...BHK_PRESETS]}
                rules={pricingRules}
                legacyRates={rates.filter((rate) => rate.scope === "society")}
                onSelect={selectMaintenanceRate}
                onEdit={editPricingRule}
                onDelete={(rule, selection) => { void deletePricingRule(rule, selection); }}
              />
              <section id="maintenance-rule-editor" className={`mb-5 rounded-xl border bg-card p-4 ${editingPricingRuleId ? "border-primary/50 ring-2 ring-primary/10" : "border-border/70"}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">{editingPricingRuleId ? "Edit maintenance rule" : "Add a maintenance rule"}</h2>
                    <p className="mt-1 text-[11px] text-muted-foreground">Create different rates for small/large 2 BHK flats, parking/no parking and rented/owner-occupied flats.</p>
                  </div>
                  <span className="rounded-md bg-muted px-2 py-1 text-[10px] text-muted-foreground">{hasActivePricingPlan ? "Active plan" : "No active plan"}</span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block text-xs font-medium text-foreground">Rule name<input className={`${input} mt-1`} value={quickRule.name} onChange={(event) => setQuickRule((current) => ({ ...current, name: event.target.value }))} placeholder="2 BHK 700–1000 sq ft" /></label>
                  <label className="block text-xs font-medium text-foreground">BHK/RK type<input className={`${input} mt-1`} value={quickRule.bhkType} onChange={(event) => setQuickRule((current) => ({ ...current, bhkType: event.target.value }))} placeholder="2 BHK or 1 RK; comma-separated allowed" /></label>
                  <label className="block text-xs font-medium text-foreground">Area measured by<select className={`${input} mt-1`} value={quickRule.areaBasis} onChange={(event) => setQuickRule((current) => ({ ...current, areaBasis: event.target.value as QuickRuleForm["areaBasis"] }))}><option value="carpet">Carpet area</option><option value="builtup">Built-up area</option></select></label>
                  <label className="block text-xs font-medium text-foreground">Minimum area<input className={`${input} mt-1`} type="number" min="0" value={quickRule.areaMin} onChange={(event) => setQuickRule((current) => ({ ...current, areaMin: event.target.value }))} placeholder="sq ft" /></label>
                  <label className="block text-xs font-medium text-foreground">Maximum area<input className={`${input} mt-1`} type="number" min="0" value={quickRule.areaMax} onChange={(event) => setQuickRule((current) => ({ ...current, areaMax: event.target.value }))} placeholder="sq ft" /></label>
                  <label className="block text-xs font-medium text-foreground">Parking<select className={`${input} mt-1`} value={quickRule.parking} onChange={(event) => setQuickRule((current) => ({ ...current, parking: event.target.value as QuickRuleForm["parking"] }))}><option value="any">With or without parking</option><option value="yes">Parking available</option><option value="no">No parking</option></select></label>
                  <label className="block text-xs font-medium text-foreground">Occupancy<select className={`${input} mt-1`} value={quickRule.occupancy} onChange={(event) => setQuickRule((current) => ({ ...current, occupancy: event.target.value as QuickRuleForm["occupancy"] }))}><option value="any">Owner/rented/vacant</option><option value="owner_occupied">Owner occupied</option><option value="rented">Rented</option><option value="vacant">Vacant</option></select></label>
                  <label className="block text-xs font-medium text-foreground">Amount type<select className={`${input} mt-1`} value={quickRule.amountMode} onChange={(event) => setQuickRule((current) => ({ ...current, amountMode: event.target.value as QuickRuleForm["amountMode"] }))}><option value="fixed">Fixed monthly amount</option><option value="per_sqft">Per sq. ft.</option></select></label>
                  <label className="block text-xs font-medium text-foreground">{quickRule.amountMode === "per_sqft" ? "Rate (₹ / sq ft)" : "Monthly amount (₹)"}<input className={`${input} mt-1`} type="number" min="0" step="0.01" value={quickRule.amount} onChange={(event) => setQuickRule((current) => ({ ...current, amount: event.target.value }))} placeholder="Required" /></label>
                  <label className="block text-xs font-medium text-foreground">Additional charge (₹)<input className={`${input} mt-1`} type="number" min="0" step="0.01" value={quickRule.additionalCharge} onChange={(event) => setQuickRule((current) => ({ ...current, additionalCharge: event.target.value }))} /></label>
                  <label className="block text-xs font-medium text-foreground">Rented surcharge (%)<input className={`${input} mt-1`} type="number" min="0" max="100" step="0.01" value={quickRule.rentalPercent} onChange={(event) => setQuickRule((current) => ({ ...current, rentalPercent: event.target.value }))} /></label>
                </div>
                <p className="mt-3 text-[11px] text-muted-foreground">Create one rule for each area and parking combination. For example, repeat 2 BHK for 0–700 sq. ft. with parking and again without parking, then add the next area slab.</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" className={primaryBtn} disabled={savingQuickRule} onClick={() => void saveQuickPricingRule()}>{savingQuickRule ? "Saving rule…" : editingPricingRuleId ? "Update maintenance rule" : "Save maintenance rule"}</button>
                  {editingPricingRuleId && (
                    <button type="button" className={ghostBtn} disabled={savingQuickRule} onClick={() => { setEditingPricingRuleId(null); setQuickRule({ name: "", bhkType: "2 BHK", areaBasis: "carpet", areaMin: "", areaMax: "", parking: "any", occupancy: "any", amountMode: "fixed", amount: "", additionalCharge: "0", rentalPercent: "0" }); }}>Cancel edit</button>
                  )}
                </div>
              </section>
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
                  <div className="flex gap-2">
                    {editingSocietyRateId && (
                      <button
                        type="button"
                        className={ghostBtn}
                        onClick={() => {
                          setEditingSocietyRateId(null);
                          setRateAmount("");
                          setRateCustomBhk("");
                          setRateBhkPreset("2 BHK");
                        }}
                      >
                        Cancel
                      </button>
                    )}
                    <button className={primaryBtn} disabled={!effectiveRateBhk || !rateAmount} onClick={() => void addRate()}>
                      {editingSocietyRateId ? "Update rate" : "Save rate"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-2">
                <h3 className="text-xs font-semibold text-foreground">Configured rates</h3>
                {rates.length === 0 && <p className="text-xs text-muted-foreground">No rates configured yet.</p>}
                {rates.map((rate, index) => (
                  <div key={rate._id ?? `${rate.scope}-${rate.bhkType}-${index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-3 text-xs">
                    <div className="flex items-center gap-3">
                      {rate.scope === "society" && (
                        <button type="button" onClick={() => editSocietyRate(rate)} className="text-primary underline underline-offset-2">
                          Edit
                        </button>
                      )}
                      {rate._id && (
                        <button
                          type="button"
                          onClick={() => void deleteMaintenanceConfiguration(rate, `${rate.scope} ${rate.bhkType}`)}
                          className="text-destructive underline underline-offset-2"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                    <span>
                      {rate.scope} · {rate.bhkType}
                    </span>
                    <span>₹{(rate.amountPaise / 100).toLocaleString("en-IN")}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-primary/25 bg-primary/[0.03] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-sm font-semibold">Send maintenance bills</h2>
                <Link href="/admin/maintenance/pricing" className="shrink-0 rounded-lg border border-primary/30 px-3 py-2 text-[11px] font-medium text-primary hover:bg-primary/10">
                  Configure rules
                </Link>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Sends one bill for the selected month to every approved flat at its own BHK rate above (1 RK / 1 BHK /
                2 BHK…). Each resident is notified with a link to their invoice. Flats already billed for this month,
                or without any rate, are skipped.
              </p>
              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="block w-full sm:w-[180px]">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">Billing month</span>
                  <input className={input} type="month" value={sendPeriod} onChange={(event) => setSendPeriod(event.target.value)} />
                </label>
                <label className="block w-full sm:w-[180px]">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">Due date</span>
                  <input className={input} type="date" value={sendDueDate} onChange={(event) => setSendDueDate(event.target.value)} />
                </label>
                <button className={`${primaryBtn} w-fit whitespace-nowrap`} disabled={sendingBills || !sendPeriod || !sendDueDate || (maintenancePricingMode === "rules" && !hasActivePricingPlan)} onClick={() => void sendBillsToAll()}>
                  {sendingBills ? "Sending…" : "Send bills"}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">Tip: keep the due date on or after today so the rates you just saved apply.</p>
              {generatedBills.length > 0 && (
                <div className="mt-4 rounded-xl border border-border/70 bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-foreground">Invoices generated in this run</p>
                    <Link href="/maintenance/history" className="text-[11px] font-medium text-primary underline underline-offset-2">Open invoice history</Link>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {generatedBills.slice(0, 12).map((bill) => (
                      <div key={bill.billId} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2">
                        <div><p className="text-xs font-medium text-foreground">Flat {bill.flat}</p><p className="text-[11px] text-muted-foreground">₹{(bill.amountPaise / 100).toLocaleString("en-IN")}</p></div>
                        <div className="flex gap-2 text-[11px]"><Link href={`/maintenance/invoice/${bill.billId}`} className="font-medium text-primary hover:underline">View</Link><a href={`/api/maintenance/invoice/${bill.billId}/pdf`} className="font-medium text-muted-foreground hover:text-foreground">PDF</a></div>
                      </div>
                    ))}
                  </div>
                  {generatedBills.length > 12 && <p className="mt-2 text-[11px] text-muted-foreground">Showing the first 12 invoices. Use invoice history for the complete list.</p>}
                </div>
              )}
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
