export const OCCUPANCY_STATUSES = ["owner_occupied", "rented", "vacant", "unknown"] as const;
export type OccupancyStatus = (typeof OCCUPANCY_STATUSES)[number];

export const PARKING_TYPES = [
  "open",
  "covered",
  "stilt",
  "basement",
  "secured",
  "other",
] as const;
export type ParkingType = (typeof PARKING_TYPES)[number];

export type RentalSurchargeBasis =
  | "base"
  | "area"
  | "parking"
  | "other"
  | "base_and_area"
  | "base_and_parking"
  | "base_and_other"
  | "total";

export type RentalSurchargeMode = "percentage" | "fixed";

export type PricingAmountMode = "fixed" | "per_sqft";
export type PricingAreaBasis = "carpet" | "builtup";

export interface FlatPricingInput {
  flatId?: string | null;
  flatNumber: string;
  bhkType: string;
  areaSqft: number | null;
  carpetAreaSqft?: number | null;
  builtupAreaSqft?: number | null;
  parkingAvailable: boolean;
  parkingSlots: number;
  parkingType?: string | null;
  occupancyStatus: OccupancyStatus;
  buildingId?: string | null;
  wingId?: string | null;
  buildingName?: string | null;
  wingName?: string | null;
  occupantName?: string | null;
  occupantEmail?: string | null;
  occupantRelationship?: string | null;
  isPrimary?: boolean;
}

export interface PricingRuleCondition {
  flatType?: string | string[] | "any" | null;
  /** Area field used for this rule's range and per-sq-ft calculation. */
  areaBasis?: PricingAreaBasis | null;
  areaMin?: number | null;
  areaMax?: number | null;
  areaMinExclusive?: boolean;
  areaMaxExclusive?: boolean;
  parkingAvailable?: boolean | "any" | null;
  parkingSlotsMin?: number | null;
  parkingSlotsMax?: number | null;
  parkingType?: string | string[] | "any" | null;
  occupancy?: OccupancyStatus | OccupancyStatus[] | "any" | null;
  buildingId?: string | null;
  wingId?: string | null;
  custom?: Array<{
    field:
      | "area"
      | "parkingSlots"
      | "parkingAvailable"
      | "occupancy"
      | "bhkType"
      | "parkingType"
      | "buildingId"
      | "wingId";
    operator: "eq" | "neq" | "gte" | "lte" | "in";
    value: unknown;
  }>;
}

export interface PricingRule {
  _id: string;
  name: string;
  description?: string;
  priority: number;
  enabled: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
  conditions: PricingRuleCondition;
  amountMode: PricingAmountMode;
  baseAmountPaise: number;
  perSqftRatePaise: number;
  additionalChargePaise: number;
  isDefault: boolean;
}

export interface ParkingChargeBand {
  _id?: string;
  minSlots: number;
  maxSlots: number | null;
  chargePerSlotPaise: number;
  fixedChargePaise: number | null;
  parkingTypes: string[] | null;
}

export interface RentalSurchargeConfig {
  enabled: boolean;
  mode: RentalSurchargeMode;
  percent: number;
  fixedPaise: number;
  basis: RentalSurchargeBasis;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface PricingPlanConfig {
  _id?: string;
  planId?: string;
  name: string;
  description?: string;
  version: number;
  status?: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  rules: PricingRule[];
  parkingCharges: ParkingChargeBand[];
  rentalSurcharge: RentalSurchargeConfig;
  defaultRuleId: string | null;
  currency: "INR";
}

export interface BillingBreakdown {
  baseMaintenancePaise: number;
  areaChargePaise: number;
  parkingChargePaise: number;
  rentalSurchargePaise: number;
  otherChargesPaise: number;
  totalPaise: number;
}

export type PricingMatchStatus = "matched" | "default" | "multiple" | "no_match";

export interface PricingCandidate {
  ruleId: string;
  name: string;
  priority: number;
  amountPaise: number | null;
}

export interface PricingCalculation extends BillingBreakdown {
  status: PricingMatchStatus;
  appliedRuleId: string | null;
  appliedRuleName: string | null;
  appliedRulePriority: number | null;
  isDefault: boolean;
  matchedRuleIds: string[];
  candidateRules: PricingCandidate[];
  conflict: boolean;
  warnings: string[];
  calculationDate: string;
  planId: string | null;
  planVersionId: string | null;
  planVersion: number | null;
  flat: {
    flatId: string | null;
    flatNumber: string;
    bhkType: string;
    areaSqft: number | null;
    parkingAvailable: boolean;
    parkingSlots: number;
    parkingType: string | null;
    occupancyStatus: OccupancyStatus;
  };
}

export interface PreviewFlat {
  flatId: string | null;
  flatNumber: string;
  buildingId: string | null;
  buildingName: string | null;
  wingId: string | null;
  wingName: string | null;
  bhkType: string;
  areaSqft: number | null;
  parkingAvailable: boolean;
  parkingSlots: number;
  parkingType: string | null;
  occupancyStatus: OccupancyStatus;
  occupantName: string | null;
  occupantEmail: string | null;
  occupantRelationship: string | null;
  isPrimary: boolean;
}

export interface PreviewFlatResult {
  flat: PreviewFlat;
  calculation: PricingCalculation;
  status: PricingMatchStatus;
}

export interface PreviewGroup {
  key: string;
  label: string;
  count: number;
  matchedCount: number;
  noMatchCount: number;
  totalPaise: number;
  baseMaintenancePaise: number;
  areaChargePaise: number;
  parkingChargePaise: number;
  rentalSurchargePaise: number;
  otherChargesPaise: number;
}

export interface PreviewSampleBill {
  ruleId: string;
  ruleName: string;
  priority: number;
  isDefault: boolean;
  flat: PreviewFlat;
  calculation: PricingCalculation;
}

export interface PricingPreview {
  planId: string;
  planName: string;
  planVersionId: string;
  planVersion: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  totalFlats: number;
  matchedFlats: number;
  multipleMatchFlats: number;
  defaultFlats: number;
  noMatchFlats: number;
  estimatedMonthlyCollectionPaise: number;
  totals: BillingBreakdown;
  byBuilding: PreviewGroup[];
  byWing: PreviewGroup[];
  byOccupancy: PreviewGroup[];
  byRule: PreviewGroup[];
  sampleBills: PreviewSampleBill[];
  overlapPairs: Array<{ ruleA: string; ruleB: string; reason: string }>;
  warnings: string[];
  flats: PreviewFlatResult[];
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function startOfDay(value: string | Date): Date {
  const date = toDate(value);
  if (!date) return new Date(NaN);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00.000Z`);
  }
  return new Date(date.getTime());
}

function endOfDay(value: string | Date): Date {
  const date = toDate(value);
  if (!date) return new Date(NaN);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T23:59:59.999Z`);
  }
  return new Date(date.getTime());
}

function effectiveAt(
  effectiveFrom: string | Date | null | undefined,
  effectiveTo: string | Date | null | undefined,
  date: Date
): boolean {
  const start = effectiveFrom ? startOfDay(String(effectiveFrom)) : new Date(-8640000000000000);
  const end = effectiveTo ? endOfDay(String(effectiveTo)) : new Date(8640000000000000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
  return date >= start && date <= end;
}

function normalizeFlatType(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "");
}

function stringList(value: unknown): string[] | null {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  const text = String(value).trim();
  return text ? [text] : [];
}

function matchesOption(
  condition: unknown,
  actual: string | null | undefined
): boolean {
  if (condition === undefined || condition === null || condition === "any") return true;
  const values = stringList(condition);
  if (!values) return false;
  const normalizedActual = actual ? normalizeFlatType(actual) : "";
  return values.some((value) => normalizeFlatType(value) === normalizedActual);
}

function customActual(
  field: string,
  flat: FlatPricingInput
): string | number | boolean | null {
  switch (field) {
    case "area":
      return flat.areaSqft;
    case "parkingSlots":
      return flat.parkingSlots;
    case "parkingAvailable":
      return flat.parkingAvailable;
    case "occupancy":
      return flat.occupancyStatus;
    case "bhkType":
      return flat.bhkType;
    case "parkingType":
      return flat.parkingType ?? null;
    case "buildingId":
      return flat.buildingId ?? null;
    case "wingId":
      return flat.wingId ?? null;
    default:
      return null;
  }
}

function areaForRule(
  condition: Pick<PricingRuleCondition, "areaBasis"> | null | undefined,
  flat: FlatPricingInput
): number | null {
  if (condition?.areaBasis === "carpet") return flat.carpetAreaSqft ?? null;
  if (condition?.areaBasis === "builtup") return flat.builtupAreaSqft ?? null;
  // Older rules used the normalized areaSqft field, which preserves backwards compatibility.
  return flat.areaSqft ?? null;
}

function customConditionMatches(
  condition: NonNullable<PricingRuleCondition["custom"]>[number],
  flat: FlatPricingInput
): boolean {
  const actual = customActual(condition.field, flat);
  const expected = condition.value;

  switch (condition.operator) {
    case "eq":
      if (Array.isArray(expected)) {
        return expected.some((item) => JSON.stringify(item) === JSON.stringify(actual));
      }
      return JSON.stringify(expected) === JSON.stringify(actual);
    case "neq":
      if (Array.isArray(expected)) {
        return !expected.some((item) => JSON.stringify(item) === JSON.stringify(actual));
      }
      return JSON.stringify(expected) !== JSON.stringify(actual);
    case "gte":
      return typeof actual === "number" && typeof expected === "number" && actual >= expected;
    case "lte":
      return typeof actual === "number" && typeof expected === "number" && actual <= expected;
    case "in":
      return Array.isArray(expected) && expected.some((item) => JSON.stringify(item) === JSON.stringify(actual));
    default:
      return false;
  }
}

function conditionMatches(
  conditions: PricingRuleCondition,
  flat: FlatPricingInput
): boolean {
  if (!matchesOption(conditions.flatType, flat.bhkType)) return false;

  if (
    conditions.areaMin !== undefined ||
    conditions.areaMax !== undefined ||
    conditions.areaMinExclusive !== undefined ||
    conditions.areaMaxExclusive !== undefined
  ) {
    const area = areaForRule(conditions, flat);
    if (area === null || area === undefined) return false;
    const min = conditions.areaMin ?? null;
    const max = conditions.areaMax ?? null;
    const minOk =
      min === null
        ? true
        : conditions.areaMinExclusive
          ? area > min
          : area >= min;
    const maxOk =
      max === null
        ? true
        : conditions.areaMaxExclusive
          ? area < max
          : area <= max;
    if (!minOk || !maxOk) return false;
  }

  if (
    conditions.parkingAvailable !== undefined &&
    conditions.parkingAvailable !== null &&
    conditions.parkingAvailable !== "any"
  ) {
    if (flat.parkingAvailable !== conditions.parkingAvailable) return false;
  }

    if (
      conditions.parkingSlotsMin !== undefined ||
      conditions.parkingSlotsMax !== undefined
    ) {
      if (conditions.parkingSlotsMin != null && flat.parkingSlots < conditions.parkingSlotsMin) {
        return false;
      }
      if (conditions.parkingSlotsMax != null && flat.parkingSlots > conditions.parkingSlotsMax) {
        return false;
      }
    }

  if (!matchesOption(conditions.parkingType, flat.parkingType)) return false;
  if (!matchesOption(conditions.occupancy, flat.occupancyStatus)) return false;

  if (
    conditions.buildingId !== undefined &&
    conditions.buildingId !== null &&
    conditions.buildingId !== "" &&
    String(conditions.buildingId) !== String(flat.buildingId ?? "")
  ) {
    return false;
  }

  if (
    conditions.wingId !== undefined &&
    conditions.wingId !== null &&
    conditions.wingId !== "" &&
    String(conditions.wingId) !== String(flat.wingId ?? "")
  ) {
    return false;
  }

  if (conditions.custom?.length) {
    for (const condition of conditions.custom) {
      if (!customConditionMatches(condition, flat)) return false;
    }
  }

  return true;
}

function ruleMatches(rule: PricingRule, flat: FlatPricingInput, date: Date): boolean {
  if (!rule.enabled) return false;
  if (!effectiveAt(rule.effectiveFrom, rule.effectiveTo, date)) return false;
  if (rule.amountMode === "per_sqft" && areaForRule(rule.conditions, flat) === null) {
    return false;
  }
  return conditionMatches(rule.conditions, flat);
}

export function estimateRulePaise(rule: PricingRule, flat: FlatPricingInput): number | null {
  const area = areaForRule(rule.conditions, flat);
  if (rule.amountMode === "per_sqft" && area === null) {
    return null;
  }
  const base =
    rule.amountMode === "per_sqft"
      ? Math.round(area! * rule.perSqftRatePaise)
      : rule.baseAmountPaise;
  return Math.max(0, base + rule.additionalChargePaise);
}

export function calculateParkingCharge(
  flat: FlatPricingInput,
  bands: ParkingChargeBand[]
): { paise: number; bandId: string | null; warnings: string[] } {
  if (!flat.parkingAvailable) {
    return { paise: 0, bandId: null, warnings: [] };
  }

  const candidates = bands.filter((band) => {
    if (flat.parkingSlots < band.minSlots) return false;
    if (band.maxSlots !== null && flat.parkingSlots > band.maxSlots) return false;
    if (band.parkingTypes && band.parkingTypes.length > 0) {
      if (!flat.parkingType) return false;
      if (!band.parkingTypes.includes(flat.parkingType)) return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    return {
      paise: 0,
      bandId: null,
      warnings: [
        `Parking is available but no parking charge band covers ${flat.parkingSlots} slot(s); ₹0 was charged.`,
      ],
    };
  }

  const band = [...candidates].sort((a, b) => a.minSlots - b.minSlots)[0];
  const paise =
    band.fixedChargePaise !== null
      ? band.fixedChargePaise
      : flat.parkingSlots * band.chargePerSlotPaise;

  return { paise, bandId: band._id ?? null, warnings: [] };
}

export function calculateRentalSurcharge(
  flat: FlatPricingInput,
  config: RentalSurchargeConfig,
  breakdown: Omit<BillingBreakdown, "rentalSurchargePaise" | "totalPaise">,
  date: Date
): number {
  if (!config.enabled || flat.occupancyStatus !== "rented") return 0;
  if (!effectiveAt(config.effectiveFrom, config.effectiveTo, date)) return 0;

  let basis = 0;
  switch (config.basis) {
    case "base":
      basis = breakdown.baseMaintenancePaise;
      break;
    case "area":
      basis = breakdown.areaChargePaise;
      break;
    case "parking":
      basis = breakdown.parkingChargePaise;
      break;
    case "other":
      basis = breakdown.otherChargesPaise;
      break;
    case "base_and_area":
      basis = breakdown.baseMaintenancePaise + breakdown.areaChargePaise;
      break;
    case "base_and_parking":
      basis = breakdown.baseMaintenancePaise + breakdown.parkingChargePaise;
      break;
    case "base_and_other":
      basis = breakdown.baseMaintenancePaise + breakdown.otherChargesPaise;
      break;
    case "total":
      basis =
        breakdown.baseMaintenancePaise +
        breakdown.areaChargePaise +
        breakdown.parkingChargePaise +
        breakdown.otherChargesPaise;
      break;
  }

  if (config.mode === "percentage") {
    return Math.round((basis * config.percent) / 100);
  }

  return Math.max(0, config.fixedPaise);
}

export function calculateFlatMaintenance(
  flat: FlatPricingInput,
  config: PricingPlanConfig,
  options: {
    calculationDate?: Date;
    planId?: string | null;
    planVersionId?: string | null;
    planVersion?: number | null;
  } = {}
): PricingCalculation {
  const date = options.calculationDate ?? new Date();
  const effectiveRules = config.rules.filter((rule) => ruleMatches(rule, flat, date));
  const sorted = [...effectiveRules].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const dateCompare =
      startOfDay(b.effectiveFrom).getTime() - startOfDay(a.effectiveFrom).getTime();
    if (dateCompare !== 0) return dateCompare;
    return a._id.localeCompare(b._id);
  });

  let applied = sorted[0] ?? null;
  let status: PricingMatchStatus = applied ? (sorted.length > 1 ? "multiple" : "matched") : "no_match";
  const warnings: string[] = [];

  if (!applied && config.defaultRuleId) {
    const fallback = config.rules.find((rule) => rule._id === config.defaultRuleId);
    if (fallback && ruleMatches(fallback, flat, date)) {
      applied = fallback;
      status = "default";
      warnings.push("No regular rule matched; the default pricing rule was applied.");
    }
  }

  if (!applied) {
    warnings.push("No pricing rule matched this flat. It is flagged for admin review and was not billed.");
  }

  if (sorted.length > 1) {
    warnings.push(
      `${sorted.length} pricing rules match this flat; the highest priority rule "${applied?.name}" was applied.`
    );
  }

  const topPriority = applied?.priority ?? null;
  const topRules = topPriority === null ? [] : sorted.filter((rule) => rule.priority === topPriority);
  const estimates = topRules.map((rule) => estimateRulePaise(rule, flat));
  const conflict =
    topRules.length > 1 && new Set(estimates.map((value) => value ?? -1)).size > 1;

  if (conflict) {
    warnings.push(
      "Multiple rules share the highest priority with different amounts; the first rule was applied deterministically."
    );
  }

  const area = applied ? areaForRule(applied.conditions, flat) : flat.areaSqft ?? null;
  const baseMaintenancePaise =
    applied && applied.amountMode === "fixed" ? applied.baseAmountPaise : 0;
  const areaChargePaise =
    applied && applied.amountMode === "per_sqft" && area !== null
      ? Math.round(area * applied.perSqftRatePaise)
      : 0;
  const otherChargesPaise = applied?.additionalChargePaise ?? 0;
  const parking = calculateParkingCharge(flat, config.parkingCharges);
  const partial = {
    baseMaintenancePaise,
    areaChargePaise,
    parkingChargePaise: parking.paise,
    otherChargesPaise,
  };
  const rentalSurchargePaise = calculateRentalSurcharge(flat, config.rentalSurcharge, partial, date);
  const totalPaise = baseMaintenancePaise + areaChargePaise + parking.paise + otherChargesPaise + rentalSurchargePaise;

  if (parking.warnings.length) warnings.push(...parking.warnings);

  return {
    baseMaintenancePaise,
    areaChargePaise,
    parkingChargePaise: parking.paise,
    rentalSurchargePaise,
    otherChargesPaise,
    totalPaise,
    status,
    appliedRuleId: applied?._id ?? null,
    appliedRuleName: applied?.name ?? null,
    appliedRulePriority: applied?.priority ?? null,
    isDefault: status === "default",
    matchedRuleIds: sorted.map((rule) => rule._id),
    candidateRules: sorted.map((rule) => ({
      ruleId: rule._id,
      name: rule.name,
      priority: rule.priority,
      amountPaise: estimateRulePaise(rule, flat),
    })),
    conflict,
    warnings,
    calculationDate: date.toISOString(),
    planId: options.planId ?? config.planId ?? null,
    planVersionId: options.planVersionId ?? config._id ?? null,
    planVersion: options.planVersion ?? config.version ?? null,
    flat: {
      flatId: flat.flatId ?? null,
      flatNumber: flat.flatNumber,
      bhkType: flat.bhkType,
      areaSqft: area,
      parkingAvailable: flat.parkingAvailable,
      parkingSlots: flat.parkingSlots,
      parkingType: flat.parkingType ?? null,
      occupancyStatus: flat.occupancyStatus,
    },
  };
}

function flatTypeValues(condition: unknown): Set<string> | null {
  if (condition === undefined || condition === null || condition === "any") return null;
  const values = stringList(condition);
  return values ? new Set(values.map(normalizeFlatType)) : new Set();
}

function parkingTypeValues(condition: unknown): Set<string> | null {
  if (condition === undefined || condition === null || condition === "any") return null;
  const values = stringList(condition);
  return values ? new Set(values.map((value) => value.toLowerCase())) : new Set();
}

function occupancyValues(condition: unknown): Set<string> | null {
  if (condition === undefined || condition === null || condition === "any") return null;
  const values = stringList(condition);
  return values ? new Set(values.map((value) => value.toLowerCase())) : new Set();
}

function rangesOverlap(
  aMin: number | null | undefined,
  aMax: number | null | undefined,
  bMin: number | null | undefined,
  bMax: number | null | undefined
): boolean {
  const aStart = aMin ?? Number.NEGATIVE_INFINITY;
  const aEnd = aMax ?? Number.POSITIVE_INFINITY;
  const bStart = bMin ?? Number.NEGATIVE_INFINITY;
  const bEnd = bMax ?? Number.POSITIVE_INFINITY;
  return Math.max(aStart, bStart) <= Math.min(aEnd, bEnd);
}

export function rulesOverlap(a: PricingRule, b: PricingRule): boolean {
  const aTypes = flatTypeValues(a.conditions.flatType);
  const bTypes = flatTypeValues(b.conditions.flatType);
  if (aTypes && bTypes) {
    let intersects = false;
    for (const type of aTypes) {
      if (bTypes.has(type)) {
        intersects = true;
        break;
      }
    }
    if (!intersects) return false;
  }

  if (
    !rangesOverlap(
      a.conditions.areaMin ?? null,
      a.conditions.areaMax ?? null,
      b.conditions.areaMin ?? null,
      b.conditions.areaMax ?? null
    )
  ) {
    return false;
  }

  const aParking = a.conditions.parkingAvailable;
  const bParking = b.conditions.parkingAvailable;
  if (aParking && bParking && aParking !== "any" && bParking !== "any" && aParking !== bParking) {
    return false;
  }

  if (
    !rangesOverlap(
      a.conditions.parkingSlotsMin ?? null,
      a.conditions.parkingSlotsMax ?? null,
      b.conditions.parkingSlotsMin ?? null,
      b.conditions.parkingSlotsMax ?? null
    )
  ) {
    return false;
  }

  const aTypesParking = parkingTypeValues(a.conditions.parkingType);
  const bTypesParking = parkingTypeValues(b.conditions.parkingType);
  if (aTypesParking && bTypesParking) {
    let intersects = false;
    for (const type of aTypesParking) {
      if (bTypesParking.has(type)) {
        intersects = true;
        break;
      }
    }
    if (!intersects) return false;
  }

  const aOccupancy = occupancyValues(a.conditions.occupancy);
  const bOccupancy = occupancyValues(b.conditions.occupancy);
  if (aOccupancy && bOccupancy) {
    let intersects = false;
    for (const value of aOccupancy) {
      if (bOccupancy.has(value)) {
        intersects = true;
        break;
      }
    }
    if (!intersects) return false;
  }

  const aBuilding = a.conditions.buildingId;
  const bBuilding = b.conditions.buildingId;
  if (aBuilding && bBuilding && String(aBuilding) !== String(bBuilding)) return false;

  const aWing = a.conditions.wingId;
  const bWing = b.conditions.wingId;
  if (aWing && bWing && String(aWing) !== String(bWing)) return false;

  if (a.conditions.custom?.length || b.conditions.custom?.length) return true;

  return true;
}

export function findOverlappingRulePairs(
  rules: PricingRule[],
  date: Date = new Date()
): Array<{ ruleA: string; ruleB: string; reason: string }> {
  const pairs: Array<{ ruleA: string; ruleB: string; reason: string }> = [];
  for (let index = 0; index < rules.length; index += 1) {
    for (let inner = index + 1; inner < rules.length; inner += 1) {
      const a = rules[index];
      const b = rules[inner];
      if (!a.enabled || !b.enabled) continue;
      if (!effectiveAt(a.effectiveFrom, a.effectiveTo, date)) continue;
      if (!effectiveAt(b.effectiveFrom, b.effectiveTo, date)) continue;
      if (rulesOverlap(a, b)) {
        pairs.push({
          ruleA: a._id,
          ruleB: b._id,
          reason: "Conditions overlap; priority decides which rule is applied.",
        });
      }
    }
  }
  return pairs;
}

function groupKey(
  flat: PreviewFlat,
  group: "building" | "wing"
): { key: string; label: string } {
  if (group === "building") {
    const id = flat.buildingId ?? "unknown";
    return { key: id, label: flat.buildingName ?? "Unknown building" };
  }
  const id = flat.wingId ?? "unknown";
  return { key: id, label: flat.wingName ?? "Unknown wing" };
}

function emptyTotals(): BillingBreakdown {
  return {
    baseMaintenancePaise: 0,
    areaChargePaise: 0,
    parkingChargePaise: 0,
    rentalSurchargePaise: 0,
    otherChargesPaise: 0,
    totalPaise: 0,
  };
}

function addTotals(target: BillingBreakdown, source: BillingBreakdown): BillingBreakdown {
  return {
    baseMaintenancePaise: target.baseMaintenancePaise + source.baseMaintenancePaise,
    areaChargePaise: target.areaChargePaise + source.areaChargePaise,
    parkingChargePaise: target.parkingChargePaise + source.parkingChargePaise,
    rentalSurchargePaise: target.rentalSurchargePaise + source.rentalSurchargePaise,
    otherChargesPaise: target.otherChargesPaise + source.otherChargesPaise,
    totalPaise: target.totalPaise + source.totalPaise,
  };
}

function makeGroup(key: string, label: string): PreviewGroup & { totals: BillingBreakdown; matched: number; noMatch: number } {
  return {
    key,
    label,
    count: 0,
    matchedCount: 0,
    noMatchCount: 0,
    totalPaise: 0,
    baseMaintenancePaise: 0,
    areaChargePaise: 0,
    parkingChargePaise: 0,
    rentalSurchargePaise: 0,
    otherChargesPaise: 0,
    totals: emptyTotals(),
    matched: 0,
    noMatch: 0,
  };
}

function finalizeGroup(group: ReturnType<typeof makeGroup>): PreviewGroup {
  return {
    key: group.key,
    label: group.label,
    count: group.count,
    matchedCount: group.matched,
    noMatchCount: group.noMatch,
    totalPaise: group.totals.totalPaise,
    baseMaintenancePaise: group.totals.baseMaintenancePaise,
    areaChargePaise: group.totals.areaChargePaise,
    parkingChargePaise: group.totals.parkingChargePaise,
    rentalSurchargePaise: group.totals.rentalSurchargePaise,
    otherChargesPaise: group.totals.otherChargesPaise,
  };
}

export function buildPricingPreview(
  config: PricingPlanConfig,
  flats: FlatPricingInput[],
  options: {
    calculationDate?: Date;
    planId?: string | null;
    planVersionId?: string | null;
    planVersion?: number | null;
  } = {}
): PricingPreview {
  const date = options.calculationDate ?? new Date();
  const results: PreviewFlatResult[] = flats.map((flat) => {
    const calculation = calculateFlatMaintenance(flat, config, {
      ...options,
      planId: options.planId ?? config.planId ?? null,
      planVersionId: options.planVersionId ?? config._id ?? null,
      planVersion: options.planVersion ?? config.version ?? null,
    });
    return {
      flat: {
        flatId: flat.flatId ?? null,
        flatNumber: flat.flatNumber,
        buildingId: flat.buildingId ?? null,
        buildingName: flat.buildingName ?? null,
        wingId: flat.wingId ?? null,
        wingName: flat.wingName ?? null,
        bhkType: flat.bhkType,
        areaSqft: flat.areaSqft ?? null,
        parkingAvailable: flat.parkingAvailable,
        parkingSlots: flat.parkingSlots,
        parkingType: flat.parkingType ?? null,
        occupancyStatus: flat.occupancyStatus,
        occupantName: flat.occupantName ?? null,
        occupantEmail: flat.occupantEmail ?? null,
        occupantRelationship: flat.occupantRelationship ?? null,
        isPrimary: flat.isPrimary ?? false,
      },
      calculation,
      status: calculation.status,
    };
  });

  const totals = results.reduce<BillingBreakdown>(
    (acc, result) => addTotals(acc, result.calculation),
    emptyTotals()
  );

  const byBuildingMap = new Map<string, ReturnType<typeof makeGroup>>();
  const byWingMap = new Map<string, ReturnType<typeof makeGroup>>();
  const byOccupancyMap = new Map<string, ReturnType<typeof makeGroup>>();
  const byRuleMap = new Map<string, ReturnType<typeof makeGroup>>();

  for (const result of results) {
    const building = groupKey(result.flat, "building");
    const wing = groupKey(result.flat, "wing");
    const occupancyKey = result.flat.occupancyStatus;
    const ruleKey = result.calculation.appliedRuleId ?? "none";
    const ruleLabel = result.calculation.appliedRuleName ?? "No matching rule";

    for (const [map, group] of [
      [byBuildingMap, building],
      [byWingMap, wing],
      [byOccupancyMap, { key: occupancyKey, label: occupancyKey }],
      [byRuleMap, { key: ruleKey, label: ruleLabel }],
    ] as Array<[Map<string, ReturnType<typeof makeGroup>>, { key: string; label: string }]>) {
      let entry = map.get(group.key);
      if (!entry) {
        entry = makeGroup(group.key, group.label);
        map.set(group.key, entry);
      }
      entry.count += 1;
      if (result.status === "no_match") entry.noMatch += 1;
      else entry.matched += 1;
      entry.totals = addTotals(entry.totals, result.calculation);
      if (result.status !== "no_match") entry.totalPaise += result.calculation.totalPaise;
      entry.baseMaintenancePaise += result.calculation.baseMaintenancePaise;
      entry.areaChargePaise += result.calculation.areaChargePaise;
      entry.parkingChargePaise += result.calculation.parkingChargePaise;
      entry.rentalSurchargePaise += result.calculation.rentalSurchargePaise;
      entry.otherChargesPaise += result.calculation.otherChargesPaise;
    }
  }

  const byRule: PreviewGroup[] = [...byRuleMap.values()]
    .map(finalizeGroup)
    .sort((a, b) => a.label.localeCompare(b.label));

  const sampleBills: PreviewSampleBill[] = [];
  const seenRules = new Set<string>();
  for (const result of results) {
    const ruleId = result.calculation.appliedRuleId ?? "none";
    if (seenRules.has(ruleId)) continue;
    seenRules.add(ruleId);
    sampleBills.push({
      ruleId,
      ruleName: result.calculation.appliedRuleName ?? "No matching rule",
      priority: result.calculation.appliedRulePriority ?? -1,
      isDefault: result.calculation.isDefault,
      flat: result.flat,
      calculation: result.calculation,
    });
  }

  const overlapPairs = findOverlappingRulePairs(config.rules, date);
  const warnings: string[] = [];

  if (overlapPairs.length > 0) {
    warnings.push(
      `${overlapPairs.length} pair(s) of rules have overlapping conditions. Preview counts multi-match flats and priority decides the applied rule.`
    );
  }
  if (results.some((result) => result.status === "multiple")) {
    warnings.push("Some flats match multiple rules; the highest-priority rule was applied.");
  }
  if (results.some((result) => result.status === "no_match")) {
    warnings.push("Some flats have no matching rule and were excluded from the estimated collection.");
  }
  if (config.rentalSurcharge.enabled && config.rentalSurcharge.mode === "percentage") {
    warnings.push("Rental surcharge is applied only to flats with occupancy status Rented.");
  }

  return {
    planId: options.planId ?? config.planId ?? "",
    planName: config.name,
    planVersionId: options.planVersionId ?? config._id ?? "",
    planVersion: options.planVersion ?? config.version ?? 0,
    effectiveFrom: config.effectiveFrom,
    effectiveTo: config.effectiveTo,
    totalFlats: results.length,
    matchedFlats: results.filter((result) => result.status !== "no_match").length,
    multipleMatchFlats: results.filter((result) => result.status === "multiple").length,
    defaultFlats: results.filter((result) => result.status === "default").length,
    noMatchFlats: results.filter((result) => result.status === "no_match").length,
    estimatedMonthlyCollectionPaise: results
      .filter((result) => result.status !== "no_match")
      .reduce((sum, result) => sum + result.calculation.totalPaise, 0),
    totals,
    byBuilding: [...byBuildingMap.values()].map(finalizeGroup).sort((a, b) => a.label.localeCompare(b.label)),
    byWing: [...byWingMap.values()].map(finalizeGroup).sort((a, b) => a.label.localeCompare(b.label)),
    byOccupancy: [...byOccupancyMap.values()].map(finalizeGroup).sort((a, b) => a.label.localeCompare(b.label)),
    byRule,
    sampleBills,
    overlapPairs,
    warnings,
    flats: results,
  };
}
