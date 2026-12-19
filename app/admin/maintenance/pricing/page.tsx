"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Coins,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";

import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";
import { formatINRFromPaise } from "@/app/lib/money";

type RuleConditions = {
  flatType?: string | string[] | "any" | null;
  areaBasis?: "carpet" | "builtup" | null;
  areaMin?: number | null;
  areaMax?: number | null;
  parkingAvailable?: boolean | "any" | null;
  parkingSlotsMin?: number | null;
  parkingSlotsMax?: number | null;
  parkingType?: string | string[] | "any" | null;
  occupancy?: string | string[] | "any" | null;
  buildingId?: string | null;
  wingId?: string | null;
  custom?: unknown[];
};

type Rule = {
  _id: string;
  name: string;
  description?: string;
  priority: number;
  enabled: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
  conditions: RuleConditions;
  amountMode: "fixed" | "per_sqft";
  baseAmountPaise: number;
  perSqftRatePaise: number;
  additionalChargePaise: number;
  isDefault: boolean;
};

type ParkingBand = {
  _id?: string;
  minSlots: number;
  maxSlots: number | null;
  chargePerSlotPaise: number;
  fixedChargePaise: number | null;
  parkingTypes: string[] | null;
};

type RentalSurcharge = {
  enabled: boolean;
  mode: "percentage" | "fixed";
  percent: number;
  fixedPaise: number;
  basis:
    | "base"
    | "area"
    | "parking"
    | "other"
    | "base_and_area"
    | "base_and_parking"
    | "base_and_other"
    | "total";
  effectiveFrom: string;
  effectiveTo: string | null;
};

type PlanVersion = {
  _id: string;
  version: number;
  status: "draft" | "active" | "superseded" | "inactive";
  name: string;
  description?: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  rules: Rule[];
  parkingCharges: ParkingBand[];
  rentalSurcharge: RentalSurcharge;
  defaultRuleId: string | null;
};

type PlanSummary = {
  _id: string;
  name: string;
  description?: string;
  status: "draft" | "active" | "inactive";
  currentVersion: {
    _id: string;
    version: number;
    status: string;
    ruleCount: number;
    parkingBandCount: number;
  } | null;
  draftVersion: { _id: string; version: number; status: string; ruleCount: number } | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  updatedAt?: string;
};

type PlanDetail = {
  plan: {
    _id: string;
    name: string;
    description?: string;
    status: "draft" | "active" | "inactive";
    activeVersionId: string | null;
    currentVersionNumber: number;
    effectiveFrom: string;
    effectiveTo: string | null;
    activatedAt?: string | null;
    deactivatedAt?: string | null;
  };
  versions: Array<{
    _id: string;
    version: number;
    status: string;
    name: string;
    effectiveFrom: string;
    effectiveTo: string | null;
    ruleCount: number;
    parkingBandCount: number;
    activatedAt?: string | null;
  }>;
  currentVersion: PlanVersion | null;
  draftVersion: PlanVersion | null;
  activeVersion: PlanVersion | null;
};

type RuleForm = {
  _id?: string;
  name: string;
  description: string;
  priority: string;
  enabled: boolean;
  effectiveFrom: string;
  effectiveTo: string;
  flatTypes: string;
  areaBasis: "auto" | "carpet" | "builtup";
  areaMin: string;
  areaMax: string;
  parkingAvailable: "any" | "yes" | "no";
  parkingSlotsMin: string;
  parkingSlotsMax: string;
  occupancy: "any" | "owner_occupied" | "rented" | "vacant";
  buildingId: string;
  wingId: string;
  amountMode: "fixed" | "per_sqft";
  baseAmount: string;
  perSqftRate: string;
  additionalCharge: string;
  isDefault: boolean;
};

type ParkingBandForm = {
  _id?: string;
  minSlots: string;
  maxSlots: string;
  chargeMode: "per_slot" | "fixed";
  chargePerSlot: string;
  fixedCharge: string;
  parkingTypes: string;
};

type RentalForm = {
  enabled: boolean;
  mode: "percentage" | "fixed";
  percent: string;
  fixedAmount: string;
  basis: RentalSurcharge["basis"];
  effectiveFrom: string;
  effectiveTo: string;
};

type PlanForm = {
  name: string;
  description: string;
  effectiveFrom: string;
  effectiveTo: string;
  rules: RuleForm[];
  parkingCharges: ParkingBandForm[];
  rentalSurcharge: RentalForm;
  defaultRuleId: string;
};

type PreviewFlat = {
  flatId: string | null;
  flatNumber: string;
  buildingName: string | null;
  wingName: string | null;
  bhkType: string;
  areaSqft: number | null;
  parkingAvailable: boolean;
  parkingSlots: number;
  occupancyStatus: string;
  occupantName: string | null;
  calculation: {
    status: "matched" | "default" | "multiple" | "no_match";
    totalPaise: number;
    baseMaintenancePaise: number;
    areaChargePaise: number;
    parkingChargePaise: number;
    rentalSurchargePaise: number;
    otherChargesPaise: number;
    appliedRuleName: string | null;
    appliedRuleId: string | null;
    matchedRuleIds: string[];
    warnings: string[];
  };
};

type Preview = {
  planId: string;
  planName: string;
  planVersion: number;
  totalFlats: number;
  matchedFlats: number;
  multipleMatchFlats: number;
  defaultFlats: number;
  noMatchFlats: number;
  estimatedMonthlyCollectionPaise: number;
  totals: {
    baseMaintenancePaise: number;
    areaChargePaise: number;
    parkingChargePaise: number;
    rentalSurchargePaise: number;
    otherChargesPaise: number;
    totalPaise: number;
  };
  byBuilding: Array<{ label: string; count: number; matchedCount: number; totalPaise: number }>;
  byWing: Array<{ label: string; count: number; matchedCount: number; totalPaise: number }>;
  byOccupancy: Array<{ label: string; count: number; matchedCount: number; totalPaise: number }>;
  byRule: Array<{ label: string; count: number; matchedCount: number; totalPaise: number }>;
  sampleBills: Array<{
    ruleId: string;
    ruleName: string;
    flat: PreviewFlat;
    calculation: PreviewFlat["calculation"];
  }>;
  overlapPairs: Array<{ ruleA: string; ruleB: string; reason: string }>;
  warnings: string[];
  flats: PreviewFlat[];
};

const INPUT =
  "h-10 w-full rounded-[10px] border border-input bg-card px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10";
const LABEL = "mb-1 block text-xs font-medium text-muted-foreground";
const PRIMARY =
  "inline-flex items-center justify-center gap-2 rounded-[10px] bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY =
  "inline-flex items-center justify-center gap-2 rounded-[10px] border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
const DANGER =
  "inline-flex items-center justify-center gap-2 rounded-[10px] border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm font-medium text-destructive transition hover:bg-destructive/20 disabled:cursor-not-allowed disabled:opacity-50";

function rupeesToPaise(value: string | number): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return Math.round(amount * 100);
}

function paiseToRupeesInput(value: number | null | undefined): string {
  return value === undefined || value === null ? "" : (value / 100).toString();
}

function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyRule(): RuleForm {
  return {
    name: "New rule",
    description: "",
    priority: "0",
    enabled: true,
    effectiveFrom: todayInput(),
    effectiveTo: "",
    flatTypes: "any",
    areaBasis: "carpet",
    areaMin: "",
    areaMax: "",
    parkingAvailable: "any",
    parkingSlotsMin: "",
    parkingSlotsMax: "",
    occupancy: "any",
    buildingId: "",
    wingId: "",
    amountMode: "fixed",
    baseAmount: "0",
    perSqftRate: "3",
    additionalCharge: "0",
    isDefault: false,
  };
}

function emptyBand(): ParkingBandForm {
  return {
    minSlots: "0",
    maxSlots: "",
    chargeMode: "per_slot",
    chargePerSlot: "0",
    fixedCharge: "",
    parkingTypes: "",
  };
}

function emptyRental(): RentalForm {
  return {
    enabled: false,
    mode: "percentage",
    percent: "10",
    fixedAmount: "",
    basis: "base",
    effectiveFrom: todayInput(),
    effectiveTo: "",
  };
}

function emptyForm(): PlanForm {
  const rule = emptyRule();
  return {
    name: "",
    description: "",
    effectiveFrom: todayInput(),
    effectiveTo: "",
    rules: [rule],
    parkingCharges: [emptyBand()],
    rentalSurcharge: emptyRental(),
    defaultRuleId: rule._id ?? "",
  };
}

function ruleFromApi(rule: Rule): RuleForm {
  const flatType = Array.isArray(rule.conditions?.flatType)
    ? rule.conditions.flatType.join(", ")
    : rule.conditions?.flatType ?? "any";
  const occupancy = rule.conditions?.occupancy;
  const occupancyValue = Array.isArray(occupancy)
    ? occupancy[0] ?? "any"
    : occupancy ?? "any";

  return {
    _id: rule._id,
    name: rule.name,
    description: rule.description ?? "",
    priority: String(rule.priority),
    enabled: rule.enabled,
    effectiveFrom: rule.effectiveFrom.slice(0, 10),
    effectiveTo: rule.effectiveTo ? rule.effectiveTo.slice(0, 10) : "",
    flatTypes: flatType || "any",
    areaBasis: rule.conditions?.areaBasis === "builtup" || rule.conditions?.areaBasis === "carpet"
      ? rule.conditions.areaBasis
      : "auto",
    areaMin: rule.conditions?.areaMin !== undefined && rule.conditions?.areaMin !== null ? String(rule.conditions.areaMin) : "",
    areaMax: rule.conditions?.areaMax !== undefined && rule.conditions?.areaMax !== null ? String(rule.conditions.areaMax) : "",
    parkingAvailable:
      rule.conditions?.parkingAvailable === false
        ? "no"
        : rule.conditions?.parkingAvailable === true
          ? "yes"
          : "any",
    parkingSlotsMin:
      rule.conditions?.parkingSlotsMin !== undefined && rule.conditions?.parkingSlotsMin !== null
        ? String(rule.conditions.parkingSlotsMin)
        : "",
    parkingSlotsMax:
      rule.conditions?.parkingSlotsMax !== undefined && rule.conditions?.parkingSlotsMax !== null
        ? String(rule.conditions.parkingSlotsMax)
        : "",
    occupancy:
      occupancyValue === "owner_occupied" ||
      occupancyValue === "rented" ||
      occupancyValue === "vacant"
        ? occupancyValue
        : "any",
    buildingId: rule.conditions?.buildingId ?? "",
    wingId: rule.conditions?.wingId ?? "",
    amountMode: rule.amountMode,
    baseAmount: paiseToRupeesInput(rule.baseAmountPaise),
    perSqftRate: paiseToRupeesInput(rule.perSqftRatePaise),
    additionalCharge: paiseToRupeesInput(rule.additionalChargePaise),
    isDefault: rule.isDefault,
  };
}

function bandFromApi(band: ParkingBand): ParkingBandForm {
  return {
    _id: band._id,
    minSlots: String(band.minSlots),
    maxSlots: band.maxSlots === null ? "" : String(band.maxSlots),
    chargeMode: band.fixedChargePaise !== null ? "fixed" : "per_slot",
    chargePerSlot: paiseToRupeesInput(band.chargePerSlotPaise),
    fixedCharge: paiseToRupeesInput(band.fixedChargePaise),
    parkingTypes: band.parkingTypes?.join(", ") ?? "",
  };
}

function rentalFromApi(rental: RentalSurcharge): RentalForm {
  return {
    enabled: rental.enabled,
    mode: rental.mode,
    percent: String(rental.percent),
    fixedAmount: paiseToRupeesInput(rental.fixedPaise),
    basis: rental.basis,
    effectiveFrom: rental.effectiveFrom.slice(0, 10),
    effectiveTo: rental.effectiveTo ? rental.effectiveTo.slice(0, 10) : "",
  };
}

function toApiRule(rule: RuleForm): Record<string, unknown> {
  return {
    ...(rule._id ? { _id: rule._id } : {}),
    name: rule.name,
    description: rule.description,
    priority: Number(rule.priority) || 0,
    enabled: rule.enabled,
    effectiveFrom: rule.effectiveFrom,
    effectiveTo: rule.effectiveTo || null,
    conditions: {
      flatType:
        rule.flatTypes.trim().toLowerCase() === "any" || !rule.flatTypes.trim()
          ? "any"
          : rule.flatTypes.split(",").map((item) => item.trim()).filter(Boolean),
      ...(rule.areaBasis !== "auto" ? { areaBasis: rule.areaBasis } : {}),
      areaMin: rule.areaMin === "" ? null : Number(rule.areaMin),
      areaMax: rule.areaMax === "" ? null : Number(rule.areaMax),
      parkingAvailable:
        rule.parkingAvailable === "any" ? "any" : rule.parkingAvailable === "yes",
      parkingSlotsMin: rule.parkingSlotsMin === "" ? null : Number(rule.parkingSlotsMin),
      parkingSlotsMax: rule.parkingSlotsMax === "" ? null : Number(rule.parkingSlotsMax),
      occupancy: rule.occupancy === "any" ? "any" : rule.occupancy,
      buildingId: rule.buildingId || null,
      wingId: rule.wingId || null,
    },
    amountMode: rule.amountMode,
    baseAmountPaise:
      rule.amountMode === "fixed" ? rupeesToPaise(rule.baseAmount) : 0,
    perSqftRatePaise:
      rule.amountMode === "per_sqft" ? rupeesToPaise(rule.perSqftRate) : 0,
    additionalChargePaise: rupeesToPaise(rule.additionalCharge),
    isDefault: rule.isDefault,
  };
}

function toApiBand(band: ParkingBandForm): Record<string, unknown> {
  return {
    minSlots: Number(band.minSlots) || 0,
    maxSlots: band.maxSlots === "" ? null : Number(band.maxSlots),
    chargePerSlotPaise:
      band.chargeMode === "per_slot" ? rupeesToPaise(band.chargePerSlot) : 0,
    fixedChargePaise:
      band.chargeMode === "fixed" ? rupeesToPaise(band.fixedCharge) : null,
    parkingTypes:
      band.parkingTypes.trim()
        ? band.parkingTypes.split(",").map((item) => item.trim()).filter(Boolean)
        : null,
  };
}

function toApiRental(rental: RentalForm): Record<string, unknown> {
  return {
    enabled: rental.enabled,
    mode: rental.mode,
    percent: Number(rental.percent) || 0,
    fixedPaise: rupeesToPaise(rental.fixedAmount),
    basis: rental.basis,
    effectiveFrom: rental.effectiveFrom,
    effectiveTo: rental.effectiveTo || null,
  };
}

function ruleSummary(rule: Rule): string {
  const parts: string[] = [];
  const flatType = rule.conditions?.flatType;
  if (flatType && flatType !== "any") {
    parts.push(Array.isArray(flatType) ? flatType.join(" / ") : flatType);
  } else {
    parts.push("Any flat type");
  }
  if (rule.conditions?.areaMin !== undefined || rule.conditions?.areaMax !== undefined) {
    const min = rule.conditions?.areaMin;
    const max = rule.conditions?.areaMax;
    parts.push(
      min === undefined && max === undefined
        ? "any area"
        : `${min ?? "any"}–${max ?? "any"} ${rule.conditions?.areaBasis === "builtup" ? "built-up" : rule.conditions?.areaBasis === "carpet" ? "carpet" : "stored/default"} sq. ft.`
    );
  }
  if (rule.conditions?.parkingAvailable !== undefined && rule.conditions.parkingAvailable !== "any") {
    parts.push(rule.conditions.parkingAvailable ? "parking" : "no parking");
  }
  if (rule.conditions?.occupancy !== undefined && rule.conditions.occupancy !== "any") {
    parts.push(
      Array.isArray(rule.conditions.occupancy)
        ? rule.conditions.occupancy.join(" / ")
        : String(rule.conditions.occupancy ?? "")
    );
  }
  const amount =
    rule.amountMode === "per_sqft"
      ? `₹${(rule.perSqftRatePaise / 100).toFixed(2)}/sq. ft.`
      : `₹${(rule.baseAmountPaise / 100).toLocaleString("en-IN")}`;
  if (rule.additionalChargePaise > 0) {
    parts.push(`+ ₹${(rule.additionalChargePaise / 100).toLocaleString("en-IN")}`);
  }
  return `${parts.join(" · ")} · ${amount}`;
}

function statusLabel(status: string) {
  if (status === "active") return "Active";
  if (status === "draft") return "Draft";
  if (status === "superseded") return "Superseded";
  if (status === "inactive") return "Inactive";
  return status;
}

export default function PricingRulesPage() {
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [form, setForm] = useState<PlanForm | null>(null);
  const [mode, setMode] = useState<"new" | "edit">("new");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [matched, setMatched] = useState<Preview["flats"] | null>(null);
  const [matchedRuleId, setMatchedRuleId] = useState("");
  const [buildings, setBuildings] = useState<Array<{ _id: string; name: string }>>([]);
  const [wings, setWings] = useState<Array<{ _id: string; name: string; buildingId: string }>>([]);
  const [ruleFilter, setRuleFilter] = useState("all");

  const refreshPlans = useCallback(async () => {
    try {
      const data = await apiFetch<{ plans: PlanSummary[] }>("/admin/maintenance/pricing");
      setPlans(data.plans ?? []);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not load pricing plans.");
    }
  }, []);

  const loadHierarchy = useCallback(async () => {
    try {
      const data = await apiFetch<{ hierarchy: any[] }>("/society-structure");
      const buildings: Array<{ _id: string; name: string }> = [];
      const wings: Array<{ _id: string; name: string; buildingId: string }> = [];
      for (const building of data.hierarchy ?? []) {
        buildings.push({ _id: String(building._id), name: building.name });
        for (const wing of building.wings ?? []) {
          wings.push({
            _id: String(wing._id),
            name: wing.name,
            buildingId: String(building._id),
          });
        }
      }
      setBuildings(buildings);
      setWings(wings);
    } catch {
      setBuildings([]);
      setWings([]);
    }
  }, []);

  const openDetail = useCallback(
    async (planId: string) => {
      setActionError("");
      setNotice("");
      setPreview(null);
      setMatched(null);
      try {
      const data = await apiFetch<PlanDetail>(`/admin/maintenance/pricing/${planId}`);
        setDetail(data);
        setMode("edit");
        const source = data.draftVersion ?? data.activeVersion ?? data.currentVersion;
        if (source) {
          setForm({
            name: data.plan.name,
            description: data.plan.description ?? "",
            effectiveFrom: data.plan.effectiveFrom.slice(0, 10),
            effectiveTo: data.plan.effectiveTo ? data.plan.effectiveTo.slice(0, 10) : "",
            rules: source.rules.map(ruleFromApi),
            parkingCharges: (source.parkingCharges ?? []).map(bandFromApi),
            rentalSurcharge: rentalFromApi(source.rentalSurcharge),
            defaultRuleId: source.defaultRuleId ?? "",
          });
        } else {
          setForm(emptyForm());
        }
      } catch (error) {
        setActionError(error instanceof Error ? error.message : "Could not open pricing plan.");
      }
    },
    []
  );

  const previewPlan = useCallback(
    async (planId: string) => {
      setActionError("");
      setNotice("");
      try {
      const data = await apiFetch<PlanDetail>(`/admin/maintenance/pricing/${planId}`);
        setDetail(data);
        setMode("edit");
        const source = data.draftVersion ?? data.activeVersion ?? data.currentVersion;
        if (source) {
          setForm({
            name: data.plan.name,
            description: data.plan.description ?? "",
            effectiveFrom: data.plan.effectiveFrom.slice(0, 10),
            effectiveTo: data.plan.effectiveTo ? data.plan.effectiveTo.slice(0, 10) : "",
            rules: source.rules.map(ruleFromApi),
            parkingCharges: (source.parkingCharges ?? []).map(bandFromApi),
            rentalSurcharge: rentalFromApi(source.rentalSurcharge),
            defaultRuleId: source.defaultRuleId ?? "",
          });
        }
        const versionId = data.draftVersion?._id ?? data.activeVersion?._id ?? data.currentVersion?._id;
        const previewData = await apiFetch<{ preview: Preview | null }>(
          `/admin/maintenance/pricing/${planId}/preview`,
          { method: "POST", body: versionId ? { versionId, includeFlats: true } : { includeFlats: true } }
        );
        setPreview(previewData.preview);
        setMatched(null);
      } catch (error) {
        setActionError(error instanceof Error ? error.message : "Could not preview pricing plan.");
      }
    },
    []
  );

  const createNew = useCallback(() => {
    setActionError("");
    setNotice("");
    setPreview(null);
    setMatched(null);
    setDetail(null);
    setMode("new");
    setForm(emptyForm());
  }, []);

  const updateRule = (index: number, patch: Partial<RuleForm>) => {
    setForm((current) => {
      if (!current) return current;
      const rules = current.rules.map((rule, ruleIndex) =>
        ruleIndex === index ? { ...rule, ...patch } : rule
      );
      return { ...current, rules };
    });
  };

  const updateBand = (index: number, patch: Partial<ParkingBandForm>) => {
    setForm((current) => {
      if (!current) return current;
      const parkingCharges = current.parkingCharges.map((band, bandIndex) =>
        bandIndex === index ? { ...band, ...patch } : band
      );
      return { ...current, parkingCharges };
    });
  };

  const updateRental = (patch: Partial<RentalForm>) => {
    setForm((current) => (current ? { ...current, rentalSurcharge: { ...current.rentalSurcharge, ...patch } } : current));
  };

  const buildVersion = () => {
    if (!form) return null;
    return {
      name: form.name,
      description: form.description,
      effectiveFrom: form.effectiveFrom,
      effectiveTo: form.effectiveTo || null,
      rules: form.rules.map(toApiRule),
      parkingCharges: form.parkingCharges.map(toApiBand),
      rentalSurcharge: toApiRental(form.rentalSurcharge),
      defaultRuleId: form.defaultRuleId || null,
    };
  };

  const savePlan = async () => {
    if (!form) return;
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const version = buildVersion();
      if (!version) return;
      if (mode === "new") {
      const data = await apiFetch<{ plan: PlanDetail }>("/admin/maintenance/pricing", {
          method: "POST",
          body: {
            name: form.name,
            description: form.description,
            effectiveFrom: form.effectiveFrom,
            effectiveTo: form.effectiveTo || null,
            version,
          },
        });
        setDetail(data.plan);
        setMode("edit");
        const source = data.plan.draftVersion ?? data.plan.activeVersion ?? data.plan.currentVersion;
        if (source) {
          setForm({
            name: data.plan.plan.name,
            description: data.plan.plan.description ?? "",
            effectiveFrom: data.plan.plan.effectiveFrom.slice(0, 10),
            effectiveTo: data.plan.plan.effectiveTo ? data.plan.plan.effectiveTo.slice(0, 10) : "",
            rules: source.rules.map(ruleFromApi),
            parkingCharges: (source.parkingCharges ?? []).map(bandFromApi),
            rentalSurcharge: rentalFromApi(source.rentalSurcharge),
            defaultRuleId: source.defaultRuleId ?? "",
          });
        }
        setNotice("Pricing plan created as a draft. Review and activate it when ready.");
      } else if (detail) {
        const data = await apiFetch<{ plan: PlanDetail }>(
        `/admin/maintenance/pricing/${detail.plan._id}`,
          { method: "PATCH", body: { ...form, version } }
        );
        setDetail(data.plan);
        const source = data.plan.draftVersion ?? data.plan.activeVersion ?? data.plan.currentVersion;
        if (source) {
          setForm({
            name: data.plan.plan.name,
            description: data.plan.plan.description ?? "",
            effectiveFrom: data.plan.plan.effectiveFrom.slice(0, 10),
            effectiveTo: data.plan.plan.effectiveTo ? data.plan.plan.effectiveTo.slice(0, 10) : "",
            rules: source.rules.map(ruleFromApi),
            parkingCharges: (source.parkingCharges ?? []).map(bandFromApi),
            rentalSurcharge: rentalFromApi(source.rentalSurcharge),
            defaultRuleId: source.defaultRuleId ?? "",
          });
        }
        setNotice("Changes saved. Activating creates/uses a new version; old bills are never recalculated.");
      }
      await refreshPlans();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not save pricing plan.");
    } finally {
      setSaving(false);
    }
  };

  const activate = async () => {
    if (!detail) return;
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const versionId = detail.draftVersion?._id ?? detail.currentVersion?._id;
      const data = await apiFetch<{ plan: PlanDetail }>(
        `/admin/maintenance/pricing/${detail.plan._id}/activate`,
        { method: "POST", body: versionId ? { versionId } : {} }
      );
      setDetail(data.plan);
      const source = data.plan.draftVersion ?? data.plan.activeVersion ?? data.plan.currentVersion;
      if (source) {
        setForm({
          name: data.plan.plan.name,
          description: data.plan.plan.description ?? "",
          effectiveFrom: data.plan.plan.effectiveFrom.slice(0, 10),
          effectiveTo: data.plan.plan.effectiveTo ? data.plan.plan.effectiveTo.slice(0, 10) : "",
          rules: source.rules.map(ruleFromApi),
          parkingCharges: (source.parkingCharges ?? []).map(bandFromApi),
          rentalSurcharge: rentalFromApi(source.rentalSurcharge),
          defaultRuleId: source.defaultRuleId ?? "",
        });
      }
      setNotice("Pricing plan activated. New bills will use this version; existing bills stay unchanged.");
      await refreshPlans();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not activate pricing plan.");
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async () => {
    if (!detail) return;
    setSaving(true);
    setActionError("");
    try {
      const data = await apiFetch<{ plan: PlanDetail }>(
        `/admin/maintenance/pricing/${detail.plan._id}/deactivate`,
        { method: "POST" }
      );
      setDetail(data.plan);
      setNotice("Pricing plan deactivated. Existing bills remain unchanged.");
      await refreshPlans();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not deactivate pricing plan.");
    } finally {
      setSaving(false);
    }
  };

  const runPreview = async () => {
    if (!detail) return;
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const versionId = detail.draftVersion?._id ?? detail.activeVersion?._id ?? detail.currentVersion?._id;
      const data = await apiFetch<{
        plan: PlanDetail["plan"];
        version: { _id: string; version: number } | null;
        preview: Preview | null;
      }>(`/admin/maintenance/pricing/${detail.plan._id}/preview`, {
        method: "POST",
        body: versionId ? { versionId, includeFlats: true } : { includeFlats: true },
      });
      setPreview(data.preview);
      setMatched(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not preview pricing.");
    } finally {
      setSaving(false);
    }
  };

  const loadMatched = async (ruleId = "") => {
    if (!detail) return;
    setSaving(true);
    setActionError("");
    try {
      const versionId = detail.draftVersion?._id ?? detail.activeVersion?._id ?? detail.currentVersion?._id;
      const query = new URLSearchParams();
      if (versionId) query.set("versionId", versionId);
      if (ruleId) query.set("ruleId", ruleId);
      const data = await apiFetch<{
        flats: PreviewFlat[];
        summary: { totalFlats: number; matchedFlats: number; noMatchFlats: number; multipleMatchFlats: number } | null;
      }>(`/admin/maintenance/pricing/${detail.plan._id}/matched-flats?${query.toString()}`);
      setMatched(data.flats);
      setMatchedRuleId(ruleId);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not load matched flats.");
    } finally {
      setSaving(false);
    }
  };

  const updateOccupancy = async (flatId: string, occupancyStatus: string) => {
    setActionError("");
    try {
      await apiFetch(`/society-structure/flats/${flatId}`, {
        method: "PATCH",
        body: { occupancyStatus },
      });
      setNotice("Occupancy updated. Preview refreshed.");
      await runPreview();
      await loadMatched(matchedRuleId);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update occupancy.");
    }
  };

  const deletePlan = async (planId: string) => {
    if (!window.confirm("Delete this pricing plan? Plans used by bills cannot be deleted.")) return;
    setActionError("");
    try {
      await apiFetch(`/admin/maintenance/pricing/${planId}`, { method: "DELETE" });
      setDetail(null);
      setForm(null);
      setPreview(null);
      setMatched(null);
      setNotice("Pricing plan deleted.");
      await refreshPlans();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not delete pricing plan.");
    }
  };

  useEffect(() => {
    setLoading(true);
    refreshPlans().finally(() => setLoading(false));
  }, [refreshPlans]);

  useEffect(() => {
    void loadHierarchy();
  }, [loadHierarchy]);

  const filteredMatched = useMemo(() => {
    if (!matched) return [];
    if (matchedRuleId === "all") return matched;
    return matched.filter((flat) =>
      flat.calculation.matchedRuleIds.includes(matchedRuleId) ||
      flat.calculation.appliedRuleId === matchedRuleId
    );
  }, [matched, matchedRuleId]);

  const selectedRuleIds = useMemo(
    () => (form?.rules ?? []).map((rule) => rule._id).filter(Boolean) as string[],
    [form]
  );

  if (loading) {
    return (
      <AppShell>
        <div className="p-8 text-sm text-muted-foreground">Loading pricing rules...</div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-[1400px] space-y-6">
        <PageHeader
          eyebrow="Maintenance"
          title="Maintenance Pricing & Rules"
          description="Create society-specific pricing plans with flat type, area, parking, occupancy and additional charges. Bills store a complete snapshot, so old invoices never change when rules are edited."
          breadcrumb={
            <div className="flex items-center gap-2">
              <a href="/admin" className="hover:text-foreground">Committee workspace</a>
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="text-foreground">Pricing Rules</span>
            </div>
          }
          action={
            <button className={PRIMARY} onClick={createNew} type="button">
              <Plus className="h-4 w-4" /> New pricing plan
            </button>
          }
        />

        {actionError && (
          <div className="flex items-start gap-2 rounded-[10px] bg-destructive/10 px-3 py-2 text-[11px] text-destructive">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-start gap-2 rounded-[10px] bg-emerald/10 px-3 py-2 text-[11px] text-emerald">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {!detail || !form ? (
          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="rounded-[14px] border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold">Pricing plans</h2>
                  <p className="text-[11px] text-muted-foreground">
                    One active plan per society is used for new monthly bills.
                  </p>
                </div>
                <button className={SECONDARY} onClick={refreshPlans} type="button">
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
              </div>
              <div className="divide-y divide-border">
                {plans.length === 0 && (
                  <div className="px-4 py-10 text-center">
                    <p className="text-sm font-medium">No pricing plans yet</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Create a plan to enable rule-based billing. Existing flat-level rates remain as a fallback until activation.
                    </p>
                    <button className={`${PRIMARY} mt-4`} onClick={createNew} type="button">
                      <Plus className="h-4 w-4" /> Create your first plan
                    </button>
                  </div>
                )}
                {plans.map((plan) => (
                  <div key={plan._id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      className="min-w-0 text-left"
                      onClick={() => openDetail(plan._id)}
                      type="button"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium">{plan.name}</span>
                        <StatusBadge
                          variant={
                            plan.status === "active"
                              ? "success"
                              : plan.status === "draft"
                                ? "warning"
                                : "neutral"
                          }
                        >
                          {statusLabel(plan.status)}
                        </StatusBadge>
                        {plan.draftVersion && (
                          <StatusBadge variant="info" size="sm">
                            Draft v{plan.draftVersion.version}
                          </StatusBadge>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {plan.currentVersion
                          ? `Current v${plan.currentVersion.version} · ${plan.currentVersion.ruleCount} rules · ${plan.currentVersion.parkingBandCount} parking bands`
                          : "No version yet"}{" "}
                        · Effective {plan.effectiveFrom.slice(0, 10)}
                        {plan.effectiveTo ? ` → ${plan.effectiveTo.slice(0, 10)}` : " (open-ended)"}
                      </p>
                    </button>
                    <div className="flex flex-wrap gap-2">
                      <button className={SECONDARY} onClick={() => openDetail(plan._id)} type="button">
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        className={SECONDARY}
onClick={() => void previewPlan(plan._id)}
                        type="button"
                      >
                        <Play className="h-3.5 w-3.5" /> Preview
                      </button>
                      {plan.status !== "active" && (
<button
                            className={SECONDARY}
                            disabled={saving}
                            onClick={() => openDetail(plan._id)}
                            type="button"
                          >
                            Activate
                          </button>
                      )}
                      {plan.status === "active" && (
                        <button
                          className={SECONDARY}
                          disabled={saving}
                          onClick={() => {
                            setDetail(null);
                            openDetail(plan._id).then(() => deactivate());
                          }}
                          type="button"
                        >
                          Deactivate
                        </button>
                      )}
                      <button
                        className={DANGER}
                        onClick={() => deletePlan(plan._id)}
                        type="button"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[14px] border border-border bg-card p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <CircleHelp className="h-4 w-4 text-primary" /> How pricing works
              </h2>
              <ul className="mt-3 space-y-2 text-[11px] leading-relaxed text-muted-foreground">
                <li>Rules are matched in priority order (lower number = higher priority).</li>
                <li>Area slabs and per-square-foot rules are supported. Parking and rental surcharges are calculated separately.</li>
                <li>If no rule matches, the flat is skipped and flagged for admin review. It is never billed incorrectly.</li>
                <li>A default rule can apply when no other rule matches.</li>
                <li>Every bill stores the plan, version, applied rules and full calculation snapshot.</li>
              </ul>
              <div className="mt-4 rounded-[10px] bg-muted/40 p-3 text-[11px] text-muted-foreground">
                <p className="flex items-center gap-2 font-medium text-foreground">
                  <Lock className="h-3.5 w-3.5" /> Historical bills
                </p>
                <p className="mt-1">
                  Editing or activating a new version never recalculates paid or issued bills. Generation is idempotent per flat and period.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <button className={SECONDARY} onClick={() => { setDetail(null); setForm(null); setPreview(null); setMatched(null); }} type="button">
                  ← All plans
                </button>
                <h2 className="mt-2 text-lg font-semibold">{detail.plan.name}</h2>
                <p className="text-[11px] text-muted-foreground">
                  Status {statusLabel(detail.plan.status)} · Version {detail.plan.currentVersionNumber} ·{" "}
                  {detail.currentVersion ? `${detail.currentVersion.rules.length} rules` : "no rules"}{" "}
                  · Effective {detail.plan.effectiveFrom.slice(0, 10)}
                  {detail.plan.effectiveTo ? ` → ${detail.plan.effectiveTo.slice(0, 10)}` : " (open-ended)"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className={SECONDARY} onClick={savePlan} disabled={saving} type="button">
                  <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save changes"}
                </button>
                <button className={SECONDARY} onClick={runPreview} disabled={saving} type="button">
                  <Play className="h-3.5 w-3.5" /> Preview
                </button>
                <button className={PRIMARY} onClick={activate} disabled={saving} type="button">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Activate
                </button>
                {detail.plan.status === "active" && (
                  <button className={SECONDARY} onClick={deactivate} disabled={saving} type="button">
                    Deactivate
                  </button>
                )}
                <button className={DANGER} onClick={() => deletePlan(detail.plan._id)} disabled={saving} type="button">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
              <div className="rounded-[14px] border border-border bg-card p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <Settings2 className="h-4 w-4 text-primary" /> Plan details
                </h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="sm:col-span-2">
                    <span className={LABEL}>Plan name</span>
                    <input
                      className={INPUT}
                      value={form.name}
                      onChange={(event) => setForm({ ...form, name: event.target.value })}
                      placeholder="e.g. Standard 2026 maintenance"
                    />
                  </label>
                  <label className="sm:col-span-2">
                    <span className={LABEL}>Description</span>
                    <input
                      className={INPUT}
                      value={form.description}
                      onChange={(event) => setForm({ ...form, description: event.target.value })}
                      placeholder="Optional note for the committee"
                    />
                  </label>
                  <label>
                    <span className={LABEL}>Effective from</span>
                    <input
                      className={INPUT}
                      type="date"
                      value={form.effectiveFrom}
                      onChange={(event) => setForm({ ...form, effectiveFrom: event.target.value })}
                    />
                  </label>
                  <label>
                    <span className={LABEL}>Effective to</span>
                    <input
                      className={INPUT}
                      type="date"
                      value={form.effectiveTo}
                      onChange={(event) => setForm({ ...form, effectiveTo: event.target.value })}
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-[14px] border border-border bg-card p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <Coins className="h-4 w-4 text-primary" /> Rental surcharge
                </h3>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Optional. Only rented flats are affected. The surcharge is shown separately on the bill.
                </p>
                <div className="mt-3 space-y-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.rentalSurcharge.enabled}
                      onChange={(event) => updateRental({ enabled: event.target.checked })}
                    />
                    Enable rental surcharge
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label>
                      <span className={LABEL}>Mode</span>
                      <select
                        className={INPUT}
                        value={form.rentalSurcharge.mode}
                        onChange={(event) =>
                          updateRental({ mode: event.target.value as "percentage" | "fixed" })
                        }
                      >
                        <option value="percentage">Percentage</option>
                        <option value="fixed">Fixed amount</option>
                      </select>
                    </label>
                    <label>
                      <span className={LABEL}>
                        {form.rentalSurcharge.mode === "percentage" ? "Percentage" : "Fixed amount (₹)"}
                      </span>
                      <input
                        className={INPUT}
                        type="number"
                        min="0"
                        step="0.01"
                        value={
                          form.rentalSurcharge.mode === "percentage"
                            ? form.rentalSurcharge.percent
                            : form.rentalSurcharge.fixedAmount
                        }
                        onChange={(event) =>
                          updateRental(
                            form.rentalSurcharge.mode === "percentage"
                              ? { percent: event.target.value }
                              : { fixedAmount: event.target.value }
                          )
                        }
                      />
                    </label>
                  </div>
                  <label>
                    <span className={LABEL}>Charge basis</span>
                    <select
                      className={INPUT}
                      value={form.rentalSurcharge.basis}
                      onChange={(event) =>
                        updateRental({ basis: event.target.value as RentalForm["basis"] })
                      }
                    >
                      <option value="base">Base maintenance only</option>
                      <option value="area">Area charge only</option>
                      <option value="parking">Parking charge only</option>
                      <option value="other">Other additional charges only</option>
                      <option value="base_and_area">Base + area</option>
                      <option value="base_and_parking">Base + parking</option>
                      <option value="base_and_other">Base + other</option>
                      <option value="total">Total before surcharge</option>
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label>
                      <span className={LABEL}>Effective from</span>
                      <input
                        className={INPUT}
                        type="date"
                        value={form.rentalSurcharge.effectiveFrom}
                        onChange={(event) =>
                          updateRental({ effectiveFrom: event.target.value })
                        }
                      />
                    </label>
                    <label>
                      <span className={LABEL}>Effective to</span>
                      <input
                        className={INPUT}
                        type="date"
                        value={form.rentalSurcharge.effectiveTo}
                        onChange={(event) => updateRental({ effectiveTo: event.target.value })}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-[14px] border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <Wand2 className="h-4 w-4 text-primary" /> Parking charges
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Bands are based on the number of parking slots. Leave the maximum open-ended for the last band.
                  </p>
                </div>
                <button
                  className={SECONDARY}
                  onClick={() =>
                    setForm((current) =>
                      current ? { ...current, parkingCharges: [...current.parkingCharges, emptyBand()] } : current
                    )
                  }
                  type="button"
                >
                  <Plus className="h-3.5 w-3.5" /> Add band
                </button>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[760px] text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-2 py-2">Min slots</th>
                      <th className="px-2 py-2">Max slots</th>
                      <th className="px-2 py-2">Charge type</th>
                      <th className="px-2 py-2">Amount (₹)</th>
                      <th className="px-2 py-2">Parking types</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {form.parkingCharges.map((band, index) => (
                      <tr key={band._id ?? index} className="border-b border-border/60">
                        <td className="px-2 py-2">
                          <input
                            className={INPUT}
                            type="number"
                            min="0"
                            value={band.minSlots}
                            onChange={(event) => updateBand(index, { minSlots: event.target.value })}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            className={INPUT}
                            type="number"
                            min="0"
                            value={band.maxSlots}
                            placeholder="Open"
                            onChange={(event) => updateBand(index, { maxSlots: event.target.value })}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            className={INPUT}
                            value={band.chargeMode}
                            onChange={(event) =>
                              updateBand(index, { chargeMode: event.target.value as "per_slot" | "fixed" })
                            }
                          >
                            <option value="per_slot">Per slot</option>
                            <option value="fixed">Fixed total</option>
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            className={INPUT}
                            type="number"
                            min="0"
                            step="0.01"
                            value={
                              band.chargeMode === "per_slot" ? band.chargePerSlot : band.fixedCharge
                            }
                            onChange={(event) =>
                              updateBand(
                                index,
                                band.chargeMode === "per_slot"
                                  ? { chargePerSlot: event.target.value }
                                  : { fixedCharge: event.target.value }
                              )
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            className={INPUT}
                            value={band.parkingTypes}
                            placeholder="open, covered, stilt"
                            onChange={(event) => updateBand(index, { parkingTypes: event.target.value })}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <button
                            className={DANGER}
                            onClick={() =>
                              setForm((current) =>
                                current
                                  ? {
                                      ...current,
                                      parkingCharges: current.parkingCharges.filter(
                                        (_, bandIndex) => bandIndex !== index
                                      ),
                                    }
                                  : current
                              )
                            }
                            type="button"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-[14px] border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <Building2 className="h-4 w-4 text-primary" /> Pricing rules
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Lower priority number wins. Conditions are AND-ed; the priority decides when several rules match.
                  </p>
                </div>
                <button
                  className={SECONDARY}
                  onClick={() =>
                    setForm((current) =>
                      current
                        ? { ...current, rules: [...current.rules, { ...emptyRule(), priority: String(current.rules.length) }] }
                        : current
                    )
                  }
                  type="button"
                >
                  <Plus className="h-3.5 w-3.5" /> Add rule
                </button>
              </div>

              <div className="mt-3 space-y-3">
                {form.rules.map((rule, index) => (
                  <div key={rule._id ?? index} className="rounded-[12px] border border-border/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          className={`${INPUT} h-9 w-52`}
                          value={rule.name}
                          onChange={(event) => updateRule(index, { name: event.target.value })}
                          placeholder="Rule name"
                        />
                        <input
                          className={`${INPUT} h-9 w-24`}
                          type="number"
                          min="0"
                          value={rule.priority}
                          onChange={(event) => updateRule(index, { priority: event.target.value })}
                          aria-label="Priority"
                        />
                        <label className="flex items-center gap-1.5 text-xs">
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={(event) => updateRule(index, { enabled: event.target.checked })}
                          />
                          Enabled
                        </label>
                        <label className="flex items-center gap-1.5 text-xs">
                          <input
                            type="checkbox"
                            checked={rule.isDefault}
                            onChange={(event) => updateRule(index, { isDefault: event.target.checked })}
                          />
                          Default
                        </label>
                      </div>
                      <div className="text-[11px] text-muted-foreground">{ruleSummary({
                        _id: rule._id ?? String(index),
                        name: rule.name,
                        priority: Number(rule.priority) || 0,
                        enabled: rule.enabled,
                        effectiveFrom: rule.effectiveFrom,
                        effectiveTo: rule.effectiveTo || null,
                        conditions: {
                          flatType: rule.flatTypes === "any" ? "any" : rule.flatTypes.split(",").map((v) => v.trim()).filter(Boolean),
                          ...(rule.areaBasis !== "auto" ? { areaBasis: rule.areaBasis } : {}),
                          areaMin: rule.areaMin === "" ? undefined : Number(rule.areaMin),
                          areaMax: rule.areaMax === "" ? undefined : Number(rule.areaMax),
                          parkingAvailable: rule.parkingAvailable === "any" ? "any" : rule.parkingAvailable === "yes",
                          parkingSlotsMin: rule.parkingSlotsMin === "" ? undefined : Number(rule.parkingSlotsMin),
                          parkingSlotsMax: rule.parkingSlotsMax === "" ? undefined : Number(rule.parkingSlotsMax),
                          occupancy: rule.occupancy === "any" ? "any" : rule.occupancy,
                          buildingId: rule.buildingId || undefined,
                          wingId: rule.wingId || undefined,
                        },
                        amountMode: rule.amountMode,
                        baseAmountPaise: rupeesToPaise(rule.baseAmount),
                        perSqftRatePaise: rupeesToPaise(rule.perSqftRate),
                        additionalChargePaise: rupeesToPaise(rule.additionalCharge),
                        isDefault: rule.isDefault,
                      })}</div>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label>
                        <span className={LABEL}>Flat type(s)</span>
                        <input
                          className={INPUT}
                          value={rule.flatTypes}
                          placeholder="any, 1 BHK, 2 BHK"
                          onChange={(event) => updateRule(index, { flatTypes: event.target.value })}
                        />
                      </label>
                      <label>
                        <span className={LABEL}>Area measured by</span>
                        <select
                          className={INPUT}
                          value={rule.areaBasis}
                          onChange={(event) => updateRule(index, { areaBasis: event.target.value as RuleForm["areaBasis"] })}
                        >
                          <option value="auto">Stored/default area</option>
                          <option value="carpet">Carpet area</option>
                          <option value="builtup">Built-up area</option>
                        </select>
                      </label>
                      <label>
                        <span className={LABEL}>Area min (sq. ft.)</span>
                        <input
                          className={INPUT}
                          type="number"
                          min="0"
                          value={rule.areaMin}
                          onChange={(event) => updateRule(index, { areaMin: event.target.value })}
                        />
                      </label>
                      <label>
                        <span className={LABEL}>Area max (sq. ft.)</span>
                        <input
                          className={INPUT}
                          type="number"
                          min="0"
                          value={rule.areaMax}
                          onChange={(event) => updateRule(index, { areaMax: event.target.value })}
                        />
                      </label>
                      <label>
                        <span className={LABEL}>Parking</span>
                        <select
                          className={INPUT}
                          value={rule.parkingAvailable}
                          onChange={(event) =>
                            updateRule(index, { parkingAvailable: event.target.value as "any" | "yes" | "no" })
                          }
                        >
                          <option value="any">Any</option>
                          <option value="yes">Available</option>
                          <option value="no">Not available</option>
                        </select>
                      </label>
                      <label>
                        <span className={LABEL}>Parking slots min</span>
                        <input
                          className={INPUT}
                          type="number"
                          min="0"
                          value={rule.parkingSlotsMin}
                          onChange={(event) => updateRule(index, { parkingSlotsMin: event.target.value })}
                        />
                      </label>
                      <label>
                        <span className={LABEL}>Parking slots max</span>
                        <input
                          className={INPUT}
                          type="number"
                          min="0"
                          value={rule.parkingSlotsMax}
                          onChange={(event) => updateRule(index, { parkingSlotsMax: event.target.value })}
                        />
                      </label>
                      <label>
                        <span className={LABEL}>Occupancy</span>
                        <select
                          className={INPUT}
                          value={rule.occupancy}
                          onChange={(event) => updateRule(index, { occupancy: event.target.value as RuleForm["occupancy"] })}
                        >
                          <option value="any">Any</option>
                          <option value="owner_occupied">Owner occupied</option>
                          <option value="rented">Rented</option>
                          <option value="vacant">Vacant</option>
                        </select>
                      </label>
                      <label>
                        <span className={LABEL}>Building</span>
                        <select
                          className={INPUT}
                          value={rule.buildingId}
                          onChange={(event) =>
                            updateRule(index, { buildingId: event.target.value, wingId: "" })
                          }
                        >
                          <option value="">Any building</option>
                          {buildings.map((building) => (
                            <option key={building._id} value={building._id}>
                              {building.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="sm:col-span-2 lg:col-span-1">
                        <span className={LABEL}>Wing</span>
                        <select
                          className={INPUT}
                          value={rule.wingId}
                          onChange={(event) => updateRule(index, { wingId: event.target.value })}
                        >
                          <option value="">Any wing</option>
                          {wings
                            .filter((wing) => !rule.buildingId || wing.buildingId === rule.buildingId)
                            .map((wing) => (
                              <option key={wing._id} value={wing._id}>
                                {wing.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        <span className={LABEL}>Amount mode</span>
                        <select
                          className={INPUT}
                          value={rule.amountMode}
                          onChange={(event) =>
                            updateRule(index, { amountMode: event.target.value as "fixed" | "per_sqft" })
                          }
                        >
                          <option value="fixed">Fixed amount</option>
                          <option value="per_sqft">Per square foot</option>
                        </select>
                      </label>
                      <label>
                        <span className={LABEL}>
                          {rule.amountMode === "fixed" ? "Base amount (₹)" : "Rate (₹/sq. ft.)"}
                        </span>
                        <input
                          className={INPUT}
                          type="number"
                          min="0"
                          step="0.01"
                          value={rule.amountMode === "fixed" ? rule.baseAmount : rule.perSqftRate}
                          onChange={(event) =>
                            updateRule(
                              index,
                              rule.amountMode === "fixed"
                                ? { baseAmount: event.target.value }
                                : { perSqftRate: event.target.value }
                            )
                          }
                        />
                      </label>
                      <label>
                        <span className={LABEL}>Additional charge (₹)</span>
                        <input
                          className={INPUT}
                          type="number"
                          min="0"
                          step="0.01"
                          value={rule.additionalCharge}
                          onChange={(event) => updateRule(index, { additionalCharge: event.target.value })}
                        />
                      </label>
                      <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
                        <button
                          className={SECONDARY}
                          onClick={() => updateRule(index, { effectiveFrom: todayInput(), effectiveTo: "" })}
                          type="button"
                        >
                          Now
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label>
                        <span className={LABEL}>Effective from</span>
                        <input
                          className={INPUT}
                          type="date"
                          value={rule.effectiveFrom}
                          onChange={(event) => updateRule(index, { effectiveFrom: event.target.value })}
                        />
                      </label>
                      <label>
                        <span className={LABEL}>Effective to</span>
                        <input
                          className={INPUT}
                          type="date"
                          value={rule.effectiveTo}
                          onChange={(event) => updateRule(index, { effectiveTo: event.target.value })}
                        />
                      </label>
                    </div>

                    <label className="mt-3 block">
                      <span className={LABEL}>Description</span>
                      <input
                        className={INPUT}
                        value={rule.description}
                        onChange={(event) => updateRule(index, { description: event.target.value })}
                        placeholder="Optional rule note"
                      />
                    </label>
                  </div>
                ))}
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label>
                  <span className={LABEL}>Default rule (when nothing else matches)</span>
                  <select
                    className={INPUT}
                    value={form.defaultRuleId}
                    onChange={(event) => setForm({ ...form, defaultRuleId: event.target.value })}
                  >
                    <option value="">None</option>
                    {form.rules
                      .filter((rule) => rule.enabled)
                      .map((rule) => (
                        <option key={rule._id ?? rule.name} value={rule._id ?? ""}>
                          {rule.name || `Rule ${rule.priority}`}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <button
                    className={SECONDARY}
                    onClick={() => {
                      setForm((current) => {
                        if (!current) return current;
                        const rules = current.rules.map((rule, index) =>
                          index === 0
                            ? { ...rule, isDefault: true }
                            : { ...rule, isDefault: false }
                        );
                        return {
                          ...current,
                          rules,
                          defaultRuleId: rules[0]?._id ?? "",
                        };
                      });
                    }}
                    type="button"
                  >
                    Use first rule as default
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-[14px] border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <Upload className="h-4 w-4 text-primary" /> Matched flats & occupancy
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Update a flat&apos;s occupancy status here; the preview recalculates immediately.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className={SECONDARY} onClick={() => loadMatched("all")} disabled={saving} type="button">
                    Show all flats
                  </button>
                  <select
                    className={`${INPUT} h-10 w-64`}
                    value={matchedRuleId}
                    onChange={(event) => void loadMatched(event.target.value)}
                  >
                    <option value="all">All rules</option>
                    {form.rules
                      .filter((rule) => rule._id)
                      .map((rule) => (
                        <option key={rule._id} value={rule._id}>
                          {rule.name || `Rule ${rule.priority}`}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {matched && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[980px] text-xs">
                    <thead>
                      <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-2 py-2">Flat</th>
                        <th className="px-2 py-2">Type / area</th>
                        <th className="px-2 py-2">Parking</th>
                        <th className="px-2 py-2">Occupancy</th>
                        <th className="px-2 py-2">Result</th>
                        <th className="px-2 py-2">Applied rule</th>
                        <th className="px-2 py-2">Total (₹)</th>
                        <th className="px-2 py-2">Breakdown</th>
                        <th className="px-2 py-2">Occupancy update</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMatched.map((flat) => (
                        <tr key={flat.flatId ?? flat.flatNumber} className="border-b border-border/60 align-top">
                          <td className="px-2 py-2 font-medium">{flat.flatNumber}</td>
                          <td className="px-2 py-2">
                            {flat.bhkType}
                            <span className="block text-[10px] text-muted-foreground">
                              {flat.areaSqft ?? "—"} sq. ft. · {flat.buildingName ?? "—"} / {flat.wingName ?? "—"}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            {flat.parkingAvailable ? `${flat.parkingSlots} slot(s)` : "No parking"}
                          </td>
                          <td className="px-2 py-2">{flat.occupancyStatus.replace("_", " ")}</td>
                          <td className="px-2 py-2">
                            <StatusBadge
                              variant={
                                flat.calculation.status === "no_match"
                                  ? "danger"
                                  : flat.calculation.status === "multiple"
                                    ? "warning"
                                    : flat.calculation.status === "default"
                                      ? "info"
                                      : "success"
                              }
                              size="sm"
                            >
                              {flat.calculation.status}
                            </StatusBadge>
                          </td>
                          <td className="px-2 py-2">{flat.calculation.appliedRuleName ?? "—"}</td>
                          <td className="px-2 py-2 font-medium">
                            {formatINRFromPaise(flat.calculation.totalPaise)}
                          </td>
                          <td className="px-2 py-2 text-[10px] text-muted-foreground">
                            Base {formatINRFromPaise(flat.calculation.baseMaintenancePaise)} · Area{" "}
                            {formatINRFromPaise(flat.calculation.areaChargePaise)} · Parking{" "}
                            {formatINRFromPaise(flat.calculation.parkingChargePaise)} · Surcharge{" "}
                            {formatINRFromPaise(flat.calculation.rentalSurchargePaise)} · Other{" "}
                            {formatINRFromPaise(flat.calculation.otherChargesPaise)}
                          </td>
                          <td className="px-2 py-2">
                            <select
                              className={`${INPUT} h-9`}
                              value={flat.occupancyStatus}
                              onChange={(event) =>
                                void updateOccupancy(flat.flatId ?? "", event.target.value)
                              }
                            >
                              <option value="owner_occupied">Owner occupied</option>
                              <option value="rented">Rented</option>
                              <option value="vacant">Vacant</option>
                              <option value="unknown">Unknown</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                      {filteredMatched.length === 0 && (
                        <tr>
                          <td className="px-2 py-6 text-center text-muted-foreground" colSpan={9}>
                            No flats match this filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {preview && (
              <div className="space-y-4">
                <div className="rounded-[14px] border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">Preview · {preview.planName} v{preview.planVersion}</h3>
                      <p className="text-[11px] text-muted-foreground">
                        {preview.totalFlats} flats · {preview.matchedFlats} matched ·{" "}
                        {preview.multipleMatchFlats} multi-match · {preview.defaultFlats} default ·{" "}
                        {preview.noMatchFlats} no match
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Estimated monthly collection</p>
                      <p className="text-lg font-semibold">
                        {formatINRFromPaise(preview.estimatedMonthlyCollectionPaise)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    <PreviewStat label="Base maintenance" value={preview.totals.baseMaintenancePaise} />
                    <PreviewStat label="Area charges" value={preview.totals.areaChargePaise} />
                    <PreviewStat label="Parking charges" value={preview.totals.parkingChargePaise} />
                    <PreviewStat label="Rental surcharges" value={preview.totals.rentalSurchargePaise} />
                    <PreviewStat label="Other charges" value={preview.totals.otherChargesPaise} />
                    <PreviewStat label="Total" value={preview.totals.totalPaise} highlight />
                  </div>

                  {preview.warnings.length > 0 && (
                    <div className="mt-3 space-y-1">
                      {preview.warnings.map((warning) => (
                        <p key={warning} className="flex items-start gap-2 text-[11px] text-amber">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {warning}
                        </p>
                      ))}
                    </div>
                  )}

                  {preview.overlapPairs.length > 0 && (
                    <div className="mt-3 rounded-[10px] border border-amber/30 bg-amber/5 p-3 text-[11px]">
                      <p className="font-medium text-amber">Overlapping rule pairs</p>
                      <ul className="mt-1 space-y-1 text-muted-foreground">
                        {preview.overlapPairs.map((pair) => (
                          <li key={`${pair.ruleA}-${pair.ruleB}`}>
                            {pair.reason} ({pair.ruleA} / {pair.ruleB})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <PreviewTable title="By building" rows={preview.byBuilding} />
                  <PreviewTable title="By wing" rows={preview.byWing} />
                  <PreviewTable title="By occupancy" rows={preview.byOccupancy} />
                  <PreviewTable title="By applied rule" rows={preview.byRule} />
                </div>

                <div className="rounded-[14px] border border-border bg-card p-4">
                  <h3 className="text-sm font-semibold">Sample bill calculations</h3>
                  <div className="mt-3 grid gap-3 lg:grid-cols-2">
                    {preview.sampleBills
                      .filter((sample) => sample.ruleId !== "none")
                      .map((sample) => (
                        <div key={sample.ruleId} className="rounded-[12px] border border-border/70 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-medium">{sample.ruleName}</p>
                            <StatusBadge variant="info" size="sm">
                              {sample.calculation.status}
                            </StatusBadge>
                          </div>
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Flat {sample.flat.flatNumber} · {sample.flat.bhkType} ·{" "}
                            {sample.flat.areaSqft ?? "—"} sq. ft. ·{" "}
                            {sample.flat.occupancyStatus.replace("_", " ")}
                          </p>
                          <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] text-muted-foreground sm:grid-cols-3">
                            <span>Base: {formatINRFromPaise(sample.calculation.baseMaintenancePaise)}</span>
                            <span>Area: {formatINRFromPaise(sample.calculation.areaChargePaise)}</span>
                            <span>Parking: {formatINRFromPaise(sample.calculation.parkingChargePaise)}</span>
                            <span>Surcharge: {formatINRFromPaise(sample.calculation.rentalSurchargePaise)}</span>
                            <span>Other: {formatINRFromPaise(sample.calculation.otherChargesPaise)}</span>
                            <span className="font-medium text-foreground">
                              Total: {formatINRFromPaise(sample.calculation.totalPaise)}
                            </span>
                          </div>
                          {sample.calculation.warnings.length > 0 && (
                            <p className="mt-2 text-[10px] text-amber">
                              {sample.calculation.warnings.join(" ")}
                            </p>
                          )}
                        </div>
                      ))}
                  </div>
                </div>

                <div className="rounded-[14px] border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">All preview flats</h3>
                      <p className="text-[11px] text-muted-foreground">
                        Flats with no matching rule are excluded from the collection estimate and must be reviewed.
                      </p>
                    </div>
                    <button
                      className={SECONDARY}
                      onClick={() => setPreview(null)}
                      type="button"
                    >
                      <X className="h-3.5 w-3.5" /> Close preview
                    </button>
                  </div>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[980px] text-xs">
                      <thead>
                        <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                          <th className="px-2 py-2">Flat</th>
                          <th className="px-2 py-2">Type / area</th>
                          <th className="px-2 py-2">Parking</th>
                          <th className="px-2 py-2">Occupancy</th>
                          <th className="px-2 py-2">Result</th>
                          <th className="px-2 py-2">Applied rule</th>
                          <th className="px-2 py-2">Matched rules</th>
                          <th className="px-2 py-2">Total (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.flats.map((flat) => (
                          <tr key={flat.flatId ?? flat.flatNumber} className="border-b border-border/60">
                            <td className="px-2 py-2 font-medium">{flat.flatNumber}</td>
                            <td className="px-2 py-2">
                              {flat.bhkType}
                              <span className="block text-[10px] text-muted-foreground">
                                {flat.areaSqft ?? "—"} sq. ft.
                              </span>
                            </td>
                            <td className="px-2 py-2">
                              {flat.parkingAvailable ? `${flat.parkingSlots} slot(s)` : "No parking"}
                            </td>
                            <td className="px-2 py-2">{flat.occupancyStatus.replace("_", " ")}</td>
                            <td className="px-2 py-2">
                              <StatusBadge
                                variant={
                                  flat.calculation.status === "no_match"
                                    ? "danger"
                                    : flat.calculation.status === "multiple"
                                      ? "warning"
                                      : flat.calculation.status === "default"
                                        ? "info"
                                        : "success"
                                }
                                size="sm"
                              >
                                {flat.calculation.status}
                              </StatusBadge>
                            </td>
                            <td className="px-2 py-2">{flat.calculation.appliedRuleName ?? "—"}</td>
                            <td className="px-2 py-2 text-[10px]">
                              {flat.calculation.matchedRuleIds.length
                                ? flat.calculation.matchedRuleIds.join(", ")
                                : "—"}
                            </td>
                            <td className="px-2 py-2">
                              {formatINRFromPaise(flat.calculation.totalPaise)}
                              {flat.calculation.status === "no_match" && (
                                <span className="block text-[10px] text-destructive">Not billed</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

function PreviewStat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-[10px] border p-3 ${
        highlight ? "border-primary/30 bg-primary/5" : "border-border/70 bg-muted/20"
      }`}
    >
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold">{formatINRFromPaise(value)}</p>
    </div>
  );
}

function PreviewTable({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ label: string; count: number; matchedCount: number; totalPaise: number }>;
}) {
  return (
    <div className="rounded-[12px] border border-border/70 p-3">
      <h4 className="text-xs font-semibold">{title}</h4>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wide text-muted-foreground">
              <th className="py-1">Name</th>
              <th className="py-1">Flats</th>
              <th className="py-1">Matched</th>
              <th className="py-1 text-right">Monthly</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 12).map((row) => (
              <tr key={row.label} className="border-t border-border/60">
                <td className="py-1">{row.label}</td>
                <td className="py-1">{row.count}</td>
                <td className="py-1">{row.matchedCount}</td>
                <td className="py-1 text-right">{formatINRFromPaise(row.totalPaise)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td className="py-2 text-muted-foreground" colSpan={4}>
                  No data
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
