import mongoose, { Types } from "mongoose";

import {
  buildPricingPreview,
  calculateFlatMaintenance,
  rulesOverlap,
  type FlatPricingInput,
  type ParkingChargeBand,
  type PreviewFlat,
  type PricingCalculation,
  type PricingPlanConfig,
  type PricingRule,
  type RentalSurchargeConfig,
  type RentalSurchargeMode,
} from "@/app/lib/maintenancePricing";
import { writeAuditLog } from "@/app/lib/audit";
import Building from "@/app/models/Building";
import Bill from "@/app/models/Bill";
import Flat from "@/app/models/Flat";
import FlatMemberAssociation from "@/app/models/FlatMemberAssociation";
import MaintenancePricingPlan from "@/app/models/MaintenancePricingPlan";
import MaintenancePricingPlanVersion, {
  toPlanConfig as versionToConfig,
} from "@/app/models/MaintenancePricingPlanVersion";
import Wing from "@/app/models/Wing";

type PlanMeta = {
  _id: string;
  societyId: string;
  name: string;
  description: string;
  status: "draft" | "active" | "inactive";
  activeVersionId: string | null;
  currentVersionNumber: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdAt: string;
  updatedAt: string;
  activatedAt: string | null;
  deactivatedAt: string | null;
};

type VersionMeta = {
  _id: string;
  planId: string;
  version: number;
  status: "draft" | "active" | "superseded" | "inactive";
  name: string;
  description: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  ruleCount: number;
  parkingBandCount: number;
  activatedAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
};

type PlanDetail = {
  plan: PlanMeta;
  versions: VersionMeta[];
  currentVersion: PricingPlanConfig | null;
  draftVersion: PricingPlanConfig | null;
  activeVersion: PricingPlanConfig | null;
};

type ValidationResult =
  | { ok: true; warnings: string[] }
  | { ok: false; message: string };

type Access = {
  societyId: string;
  actorId: string;
  platformAdmin: boolean;
  membershipRole: string;
};

function isObjectId(value: unknown): value is mongoose.Types.ObjectId {
  return value instanceof mongoose.Types.ObjectId;
}

function toId(value: unknown): string | null {
  if (!value) return null;
  return String(value);
}

function planMeta(plan: any): PlanMeta {
  return {
    _id: String(plan._id),
    societyId: String(plan.societyId),
    name: plan.name,
    description: plan.description ?? "",
    status: plan.status,
    activeVersionId: toId(plan.activeVersionId),
    currentVersionNumber: plan.currentVersionNumber ?? 1,
    effectiveFrom: new Date(plan.effectiveFrom).toISOString(),
    effectiveTo: plan.effectiveTo ? new Date(plan.effectiveTo).toISOString() : null,
    createdAt: plan.createdAt ? new Date(plan.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: plan.updatedAt ? new Date(plan.updatedAt).toISOString() : new Date().toISOString(),
    activatedAt: plan.activatedAt ? new Date(plan.activatedAt).toISOString() : null,
    deactivatedAt: plan.deactivatedAt ? new Date(plan.deactivatedAt).toISOString() : null,
  };
}

function versionMeta(version: any): VersionMeta {
  return {
    _id: String(version._id),
    planId: String(version.planId),
    version: version.version,
    status: version.status,
    name: version.name,
    description: version.description ?? "",
    effectiveFrom: new Date(version.effectiveFrom).toISOString(),
    effectiveTo: version.effectiveTo ? new Date(version.effectiveTo).toISOString() : null,
    ruleCount: version.rules?.length ?? 0,
    parkingBandCount: version.parkingCharges?.length ?? 0,
    activatedAt: version.activatedAt ? new Date(version.activatedAt).toISOString() : null,
    deactivatedAt: version.deactivatedAt ? new Date(version.deactivatedAt).toISOString() : null,
    createdAt: version.createdAt ? new Date(version.createdAt).toISOString() : new Date().toISOString(),
  };
}

function normalizeRuleInput(rule: PricingRule | Record<string, any>): PricingRule {
  const effectiveFrom = new Date(rule.effectiveFrom);
  const effectiveTo = rule.effectiveTo ? new Date(rule.effectiveTo) : null;
  if (Number.isNaN(effectiveFrom.getTime())) {
    throw new Error("Rule effectiveFrom is not a valid date.");
  }
  if (effectiveTo && Number.isNaN(effectiveTo.getTime())) {
    throw new Error("Rule effectiveTo is not a valid date.");
  }
  const amountMode = rule.amountMode === "per_sqft" ? "per_sqft" : "fixed";
  return {
    _id: rule._id ? String(rule._id) : new Types.ObjectId().toHexString(),
    name: rule.name,
    description: rule.description ?? "",
    priority: Number(rule.priority ?? 0),
    enabled: rule.enabled ?? true,
    effectiveFrom: effectiveFrom.toISOString(),
    effectiveTo: effectiveTo ? effectiveTo.toISOString() : null,
    conditions: (rule.conditions ?? {}) as PricingRule["conditions"],
    amountMode,
    baseAmountPaise:
      amountMode === "fixed" ? Number(rule.baseAmountPaise ?? 0) : 0,
    perSqftRatePaise:
      amountMode === "per_sqft" ? Number(rule.perSqftRatePaise ?? 0) : 0,
    additionalChargePaise: Number(rule.additionalChargePaise ?? 0),
    isDefault: rule.isDefault ?? false,
  };
}

function normalizeParkingBand(band: ParkingChargeBand | Record<string, any>): ParkingChargeBand {
  return {
    _id: band._id ? String(band._id) : new Types.ObjectId().toHexString(),
    minSlots: Number(band.minSlots ?? 0),
    maxSlots: band.maxSlots === undefined || band.maxSlots === null ? null : Number(band.maxSlots),
    chargePerSlotPaise: Number(band.chargePerSlotPaise ?? 0),
    fixedChargePaise:
      band.fixedChargePaise === undefined || band.fixedChargePaise === null
        ? null
        : Number(band.fixedChargePaise),
    parkingTypes: band.parkingTypes ?? null,
  };
}

function normalizeRentalSurcharge(
  surcharge: Partial<RentalSurchargeConfig> | Record<string, any> | undefined,
  fallback: RentalSurchargeConfig
): RentalSurchargeConfig {
  const source = surcharge ?? {};
  const mode: RentalSurchargeMode = source.mode === "fixed" ? "fixed" : "percentage";
  return {
    enabled: source.enabled ?? fallback.enabled ?? false,
    mode,
    percent: Number(source.percent ?? fallback.percent ?? 0),
    fixedPaise: Number(source.fixedPaise ?? fallback.fixedPaise ?? 0),
    basis: source.basis ?? fallback.basis ?? "base",
    effectiveFrom: new Date(
      source.effectiveFrom ?? fallback.effectiveFrom ?? Date.now()
    ).toISOString(),
    effectiveTo: source.effectiveTo
      ? new Date(source.effectiveTo).toISOString()
      : fallback.effectiveTo
        ? new Date(fallback.effectiveTo).toISOString()
        : null,
  };
}

function configFromParts(input: {
  _id?: string;
  planId?: string | null;
  name: string;
  description?: string;
  version: number;
  status?: string;
  effectiveFrom: string | Date;
  effectiveTo: string | Date | null;
  rules: PricingRule[];
  parkingCharges: ParkingChargeBand[];
  rentalSurcharge: RentalSurchargeConfig;
  defaultRuleId: string | null;
}): PricingPlanConfig {
  return {
    _id: input._id,
    planId: input.planId ?? "",
    name: input.name,
    description: input.description ?? "",
    version: input.version,
    status: input.status,
    effectiveFrom: new Date(input.effectiveFrom).toISOString(),
    effectiveTo: input.effectiveTo ? new Date(input.effectiveTo).toISOString() : null,
    rules: input.rules,
    parkingCharges: input.parkingCharges,
    rentalSurcharge: input.rentalSurcharge,
    defaultRuleId: input.defaultRuleId,
    currency: "INR",
  };
}

function ruleSignature(rule: PricingRule): string {
  return `${rule.amountMode}:${rule.baseAmountPaise}:${rule.perSqftRatePaise}:${rule.additionalChargePaise}`;
}

function validatePricingConfig(config: PricingPlanConfig): ValidationResult {
  if (!config.name || !config.name.trim()) {
    return { ok: false, message: "Plan name is required." };
  }
  if (!config.rules || config.rules.length === 0) {
    return { ok: false, message: "At least one pricing rule is required." };
  }

  const start = new Date(config.effectiveFrom);
  const end = config.effectiveTo ? new Date(config.effectiveTo) : null;
  if (Number.isNaN(start.getTime()) || (end && Number.isNaN(end.getTime()))) {
    return { ok: false, message: "Plan effective dates are invalid." };
  }
  if (end && start > end) {
    return { ok: false, message: "Plan effectiveTo must be on or after effectiveFrom." };
  }

  const ruleIds = new Set<string>();
  for (const rule of config.rules) {
    if (!rule._id || ruleIds.has(rule._id)) {
      return { ok: false, message: "Each pricing rule must have a unique id." };
    }
    ruleIds.add(rule._id);
    if (!rule.name || !rule.name.trim()) {
      return { ok: false, message: "Every pricing rule needs a name." };
    }
    if (!Number.isSafeInteger(rule.priority) || rule.priority < 0) {
      return { ok: false, message: `Rule "${rule.name}" has an invalid priority.` };
    }
    if (!Number.isSafeInteger(rule.baseAmountPaise) || rule.baseAmountPaise < 0) {
      return { ok: false, message: `Rule "${rule.name}" has an invalid base amount.` };
    }
    if (!Number.isSafeInteger(rule.perSqftRatePaise) || rule.perSqftRatePaise < 0) {
      return { ok: false, message: `Rule "${rule.name}" has an invalid per-square-foot rate.` };
    }
    if (!Number.isSafeInteger(rule.additionalChargePaise) || rule.additionalChargePaise < 0) {
      return { ok: false, message: `Rule "${rule.name}" has an invalid additional charge.` };
    }
    if (rule.amountMode === "per_sqft" && rule.perSqftRatePaise === 0) {
      return { ok: false, message: `Rule "${rule.name}" uses per-square-foot pricing with a zero rate.` };
    }
    const ruleStart = new Date(rule.effectiveFrom);
    const ruleEnd = rule.effectiveTo ? new Date(rule.effectiveTo) : null;
    if (Number.isNaN(ruleStart.getTime()) || (ruleEnd && Number.isNaN(ruleEnd.getTime()))) {
      return { ok: false, message: `Rule "${rule.name}" has an invalid effective date.` };
    }
    if (ruleEnd && ruleStart > ruleEnd) {
      return { ok: false, message: `Rule "${rule.name}" effectiveTo is before effectiveFrom.` };
    }
    const conditions = rule.conditions as Record<string, any>;
    const min = conditions.areaMin;
    const max = conditions.areaMax;
    if (
      (typeof min === "number" && typeof max === "number" && min > max) ||
      (typeof conditions.parkingSlotsMin === "number" &&
        typeof conditions.parkingSlotsMax === "number" &&
        conditions.parkingSlotsMin > conditions.parkingSlotsMax)
    ) {
      return { ok: false, message: `Rule "${rule.name}" has an inverted area or parking-slot range.` };
    }
  }

  const ids = new Set(config.rules.map((rule) => rule._id));
  if (config.defaultRuleId && !ids.has(config.defaultRuleId)) {
    return { ok: false, message: "The default rule id does not belong to this plan." };
  }

  const bands = config.parkingCharges ?? [];
  const sortedBands = [...bands].sort((a, b) => a.minSlots - b.minSlots);
  for (const band of sortedBands) {
    if (!Number.isSafeInteger(band.minSlots) || band.minSlots < 0) {
      return { ok: false, message: "Parking bands must use a non-negative minimum slot count." };
    }
    if (band.maxSlots !== null && (!Number.isSafeInteger(band.maxSlots) || band.maxSlots < band.minSlots)) {
      return { ok: false, message: "A parking band's maximum slots must be greater than or equal to its minimum." };
    }
  }
  for (let index = 1; index < sortedBands.length; index += 1) {
    const previous = sortedBands[index - 1];
    const current = sortedBands[index];
    if (previous.maxSlots !== null && current.minSlots <= previous.maxSlots) {
      return {
        ok: false,
        message: "Parking charge bands overlap. Adjust the slot ranges so they do not overlap.",
      };
    }
  }

  const surcharge = config.rentalSurcharge;
  if (surcharge.enabled) {
    if (surcharge.mode === "percentage") {
      if (!Number.isFinite(surcharge.percent) || surcharge.percent <= 0) {
        return { ok: false, message: "Enable a rental surcharge percentage greater than zero." };
      }
    } else if (!Number.isSafeInteger(surcharge.fixedPaise) || surcharge.fixedPaise <= 0) {
      return { ok: false, message: "Enable a rental surcharge with a fixed amount greater than zero." };
    }
    const surchargeStart = new Date(surcharge.effectiveFrom);
    const surchargeEnd = surcharge.effectiveTo ? new Date(surcharge.effectiveTo) : null;
    if (Number.isNaN(surchargeStart.getTime()) || (surchargeEnd && Number.isNaN(surchargeEnd.getTime()))) {
      return { ok: false, message: "Rental surcharge effective dates are invalid." };
    }
    if (surchargeEnd && surchargeStart > surchargeEnd) {
      return { ok: false, message: "Rental surcharge effectiveTo is before effectiveFrom." };
    }
  }

  const warnings: string[] = [];
  for (let index = 0; index < config.rules.length; index += 1) {
    for (let inner = index + 1; inner < config.rules.length; inner += 1) {
      const a = config.rules[index];
      const b = config.rules[inner];
      if (!rulesOverlap(a, b)) continue;
      if (a.priority === b.priority && ruleSignature(a) !== ruleSignature(b)) {
        return {
          ok: false,
          message: `Rules "${a.name}" and "${b.name}" overlap and share priority ${a.priority} with different amounts. Give them different priorities or make one condition narrower.`,
        };
      }
      if (a.priority !== b.priority) {
        warnings.push(
          `Rules "${a.name}" and "${b.name}" overlap; priority ${a.priority} and ${b.priority} decide the applied rule.`
        );
      }
    }
  }

  return { ok: true, warnings };
}

async function findPlan(planId: string, societyId: string) {
  if (!mongoose.Types.ObjectId.isValid(planId)) return null;
  // Several mutation flows update plan metadata with `save()`. Keep this as a
  // hydrated document instead of returning a lean plain object.
  return MaintenancePricingPlan.findOne({ _id: planId, societyId });
}

async function findVersions(planId: string) {
  return MaintenancePricingPlanVersion.find({ planId }).sort({ version: -1 }).lean();
}

async function ensureDraftVersion(
  plan: any,
  access: Access
): Promise<any> {
  const drafts = await MaintenancePricingPlanVersion.find({
    planId: plan._id,
    status: "draft",
  })
    .sort({ version: -1 })
    .lean();
  if (drafts[0]) return drafts[0];

  const published = await MaintenancePricingPlanVersion.find({
    planId: plan._id,
    status: { $in: ["active", "superseded"] },
  })
    .sort({ version: -1 })
    .lean();

  const base =
    published[0] ??
    (await MaintenancePricingPlanVersion.findOne({ planId: plan._id })
      .sort({ version: -1 })
      .lean());

  if (!base) throw new Error("This pricing plan has no version to edit.");

  const baseConfig = versionToConfig(base)!;
  const cloned = cloneConfigForDraft(baseConfig);
  const versionNumber = (plan.currentVersionNumber ?? base.version) + 1;
  const config = configFromParts({
    _id: String(base._id),
    planId: String(plan._id),
    name: base.name,
    description: base.description ?? "",
    version: versionNumber,
    effectiveFrom: base.effectiveFrom,
    effectiveTo: base.effectiveTo,
    rules: cloned.rules,
    parkingCharges: cloned.parkingCharges,
    rentalSurcharge: baseConfig.rentalSurcharge,
    defaultRuleId: cloned.defaultRuleId,
  });

  const validation = validatePricingConfig(config);
  if (!validation.ok) throw new Error(validation.message);

  const draft = await MaintenancePricingPlanVersion.create(
    versionDocumentFromConfig(
      config,
      String(plan._id),
      versionNumber,
      "draft",
      access.actorId
    )
  );
  plan.currentVersionNumber = versionNumber;
  await plan.save();
  return draft;
}

function cloneRulesWithNewIds(rules: PricingRule[]): PricingRule[] {
  return rules.map((rule) => ({
    ...rule,
    _id: new Types.ObjectId().toHexString(),
  }));
}

function cloneBandsWithNewIds(bands: ParkingChargeBand[]): ParkingChargeBand[] {
  return bands.map((band) => ({
    ...band,
    _id: new Types.ObjectId().toHexString(),
  }));
}

function cloneConfigForDraft(config: PricingPlanConfig): {
  rules: PricingRule[];
  parkingCharges: ParkingChargeBand[];
  defaultRuleId: string | null;
} {
  // Rule ids are the identity used by the editor and by the rule endpoints.
  // Keep them stable between published and draft versions so an edit made
  // from the active version can be applied to the newly-created draft.
  // Parking bands are intentionally still cloned because they are not exposed
  // as independently editable rule resources.
  const rules = config.rules.map((rule) => ({ ...rule, _id: String(rule._id) }));
  const parkingCharges = cloneBandsWithNewIds(config.parkingCharges ?? []);
  return {
    rules,
    parkingCharges,
    defaultRuleId: config.defaultRuleId ? String(config.defaultRuleId) : null,
  };
}

/**
 * Older drafts were created before rule ids were kept stable and therefore
 * contain newly-generated ids. Resolve an active-version id to the matching
 * draft position for those drafts so they remain editable instead of failing
 * with "Pricing rule not found".
 */
async function findDraftRuleIndex(
  plan: any,
  draft: any,
  rules: PricingRule[],
  requestedRuleId: string
): Promise<number> {
  const directIndex = rules.findIndex((rule) => String(rule._id) === requestedRuleId);
  if (directIndex >= 0) return directIndex;

  const published = plan.activeVersionId
    ? await MaintenancePricingPlanVersion.findOne({
        _id: plan.activeVersionId,
        planId: plan._id,
      }).lean()
    : await MaintenancePricingPlanVersion.findOne({
        planId: plan._id,
        status: { $in: ["active", "superseded"] },
      })
        .sort({ version: -1 })
        .lean();

  if (!published || String(published._id) === String(draft._id)) return -1;

  const publishedConfig = versionToConfig(published);
  const publishedIndex = publishedConfig?.rules.findIndex(
    (rule) => String(rule._id) === requestedRuleId
  ) ?? -1;

  return publishedIndex >= 0 && publishedIndex < rules.length ? publishedIndex : -1;
}

function versionDocumentFromConfig(
  config: PricingPlanConfig,
  planId: string,
  version: number,
  status: "draft" | "active" | "superseded" | "inactive",
  createdBy: string,
  activatedBy?: string | null
) {
  return {
    planId: new Types.ObjectId(planId),
    version,
    status,
    name: config.name,
    description: config.description ?? "",
    effectiveFrom: new Date(config.effectiveFrom),
    effectiveTo: config.effectiveTo ? new Date(config.effectiveTo) : null,
    rules: config.rules.map((rule) => ({
      ...rule,
      _id: rule._id,
      effectiveFrom: new Date(rule.effectiveFrom),
      effectiveTo: rule.effectiveTo ? new Date(rule.effectiveTo) : null,
    })),
    parkingCharges: (config.parkingCharges ?? []).map((band) => ({
      ...band,
      _id: band._id ?? new Types.ObjectId().toHexString(),
      parkingTypes: band.parkingTypes ?? null,
    })),
    rentalSurcharge: {
      enabled: config.rentalSurcharge.enabled,
      mode: config.rentalSurcharge.mode,
      percent: config.rentalSurcharge.percent,
      fixedPaise: config.rentalSurcharge.fixedPaise,
      basis: config.rentalSurcharge.basis,
      effectiveFrom: new Date(config.rentalSurcharge.effectiveFrom),
      effectiveTo: config.rentalSurcharge.effectiveTo
        ? new Date(config.rentalSurcharge.effectiveTo)
        : null,
    },
    defaultRuleId: config.defaultRuleId ?? null,
    currency: "INR",
    createdBy: new Types.ObjectId(createdBy),
    activatedAt: status === "active" ? new Date() : null,
    activatedBy:
      status === "active" && activatedBy ? new Types.ObjectId(activatedBy) : null,
    deactivatedAt: null,
    deactivatedBy: null,
  };
}

async function getPlanDetail(
  plan: any,
  versions: any[]
): Promise<PlanDetail> {
  const active = plan.activeVersionId
    ? versions.find((version) => String(version._id) === String(plan.activeVersionId)) ?? null
    : null;
  const draft = versions.find((version) => version.status === "draft") ?? null;
  const source = active ?? draft ?? versions[0] ?? null;
  const current = source ? versionToConfig(source) : null;
  return {
    plan: planMeta(plan),
    versions: versions.map(versionMeta),
    currentVersion: current,
    draftVersion: draft ? versionToConfig(draft) : null,
    activeVersion: active ? versionToConfig(active) : null,
  };
}

async function buildFlatInputs(
  societyId: string
): Promise<FlatPricingInput[]> {
  const [flats, buildings, wings, associations] = await Promise.all([
    Flat.find({ societyId, active: { $ne: false } })
      .select(
        "number bhkType carpetArea builtupArea parkingAvailable parkingSlots parkingType occupancyStatus buildingId wingId status"
      )
      .lean(),
    Building.find({ societyId }).select("_id name").lean(),
    Wing.find({ societyId }).select("_id name").lean(),
    FlatMemberAssociation.find({ societyId, status: "approved" })
      .sort({ isPrimary: -1, createdAt: 1 })
      .populate("userId", "name email")
      .lean(),
  ]);

  const buildingNames = new Map(
    buildings.map((building) => [String(building._id), building.name])
  );
  const wingNames = new Map(wings.map((wing) => [String(wing._id), wing.name]));
  const primaryByFlat = new Map<string, any>();
  for (const association of associations) {
    const flatId = String(association.flatId);
    const existing = primaryByFlat.get(flatId);
    if (!existing || association.isPrimary) primaryByFlat.set(flatId, association);
  }

  return flats.map((flat) => {
    const association = primaryByFlat.get(String(flat._id));
    const user: any = association?.userId;
    const occupant = user && typeof user === "object" ? user : null;
    const area =
      flat.carpetArea !== null && flat.carpetArea !== undefined
        ? Number(flat.carpetArea)
        : flat.builtupArea !== null && flat.builtupArea !== undefined
          ? Number(flat.builtupArea)
          : null;
    return {
      flatId: String(flat._id),
      flatNumber: flat.number,
      bhkType: flat.bhkType,
      areaSqft: area && area >= 0 ? area : null,
      carpetAreaSqft: flat.carpetArea !== null && flat.carpetArea !== undefined ? Number(flat.carpetArea) : null,
      builtupAreaSqft: flat.builtupArea !== null && flat.builtupArea !== undefined ? Number(flat.builtupArea) : null,
      parkingAvailable: Boolean(flat.parkingAvailable ?? false),
      parkingSlots: Number(flat.parkingSlots ?? 0),
      parkingType: flat.parkingType ?? null,
      occupancyStatus: (["owner_occupied", "rented", "vacant", "unknown"] as const).includes(
        flat.occupancyStatus as any
      )
        ? (flat.occupancyStatus as FlatPricingInput["occupancyStatus"])
        : "unknown",
      buildingId: String(flat.buildingId),
      wingId: String(flat.wingId),
      buildingName: buildingNames.get(String(flat.buildingId)) ?? null,
      wingName: wingNames.get(String(flat.wingId)) ?? null,
      occupantName: occupant?.name ?? null,
      occupantEmail: occupant?.email ?? null,
      occupantRelationship: association?.relationship ?? null,
      isPrimary: Boolean(association?.isPrimary),
    } satisfies FlatPricingInput;
  });
}

export async function createPricingPlan(
  input: {
    name: string;
    description?: string;
    effectiveFrom: string;
    effectiveTo?: string | null;
    version: Record<string, any>;
  },
  access: Access
): Promise<PlanDetail> {
  const versionInput = input.version;
  const effectiveFrom = new Date(input.effectiveFrom);
  const effectiveTo = input.effectiveTo ? new Date(input.effectiveTo) : null;
  if (Number.isNaN(effectiveFrom.getTime()) || (effectiveTo && Number.isNaN(effectiveTo.getTime()))) {
    throw new Error("Plan effective dates are invalid.");
  }
  if (effectiveTo && effectiveFrom > effectiveTo) {
    throw new Error("Plan effectiveTo must be on or after effectiveFrom.");
  }

  const rules = (versionInput.rules ?? []).map(normalizeRuleInput);
  if (rules.length === 0) throw new Error("At least one pricing rule is required.");

  const parkingCharges = (versionInput.parkingCharges ?? []).map(normalizeParkingBand);
  const rentalSurcharge = normalizeRentalSurcharge(versionInput.rentalSurcharge, {
    enabled: false,
    mode: "percentage",
    percent: 0,
    fixedPaise: 0,
    basis: "base",
    effectiveFrom: effectiveFrom.toISOString(),
    effectiveTo: null,
  });
  const defaultRuleId = versionInput.defaultRuleId ?? null;

  const config = configFromParts({
    name: versionInput.name ?? input.name,
    description: versionInput.description ?? input.description ?? "",
    version: 1,
    effectiveFrom: effectiveFrom.toISOString(),
    effectiveTo: effectiveTo ? effectiveTo.toISOString() : null,
    rules,
    parkingCharges,
    rentalSurcharge,
    defaultRuleId,
  });

  const validation = validatePricingConfig(config);
  if (!validation.ok) throw new Error(validation.message);

  const plan = await MaintenancePricingPlan.create({
    societyId: new Types.ObjectId(access.societyId),
    name: input.name,
    description: input.description ?? "",
    status: "draft",
    activeVersionId: null,
    currentVersionNumber: 1,
    effectiveFrom,
    effectiveTo,
    createdBy: new Types.ObjectId(access.actorId),
  });

  const version = await MaintenancePricingPlanVersion.create(
    versionDocumentFromConfig(
      config,
      String(plan._id),
      1,
      "draft",
      access.actorId
    )
  );

  await writeAuditLog({
    societyId: access.societyId,
    actorId: access.actorId,
    action: "maintenance.pricing.plan_created",
    entityType: "MaintenancePricingPlan",
    entityId: String(plan._id),
    after: {
      planId: String(plan._id),
      versionId: String(version._id),
      version: 1,
      status: "draft",
      effectiveFrom: effectiveFrom.toISOString(),
      effectiveTo: effectiveTo ? effectiveTo.toISOString() : null,
      ruleCount: rules.length,
      warnings: validation.warnings,
    },
  });

  const versions = await findVersions(String(plan._id));
  return getPlanDetail(plan, versions);
}

export async function updatePricingPlan(
  planId: string,
  societyId: string,
  input: {
    name?: string;
    description?: string;
    effectiveFrom?: string;
    effectiveTo?: string | null;
    version?: Record<string, any>;
  },
  access: Access
): Promise<PlanDetail> {
  const plan = await findPlan(planId, societyId);
  if (!plan) throw new Error("Pricing plan not found.");

  const drafts = await MaintenancePricingPlanVersion.find({
    planId: plan._id,
    status: "draft",
  })
    .sort({ version: -1 })
    .lean();

  let draft = drafts[0] ?? null;
  let createdDraft = false;

  if (!draft) {
    const published = await MaintenancePricingPlanVersion.find({
      planId: plan._id,
      status: { $in: ["active", "superseded"] },
    })
      .sort({ version: -1 })
      .lean();

    const base = published[0] ?? (await MaintenancePricingPlanVersion.findOne({ planId: plan._id }).sort({ version: -1 }).lean());
    if (!base) throw new Error("This pricing plan has no version to edit.");

    const baseConfig = versionToConfig(base)!;
    const cloned = cloneConfigForDraft(baseConfig);
    const versionNumber = (plan.currentVersionNumber ?? base.version) + 1;
    const config = configFromParts({
      _id: String(base._id),
      planId: String(plan._id),
      name: input.name ?? base.name,
      description: input.description ?? base.description ?? "",
      version: versionNumber,
      effectiveFrom: input.effectiveFrom ?? base.effectiveFrom,
      effectiveTo: input.effectiveTo !== undefined ? input.effectiveTo : base.effectiveTo,
      rules: cloned.rules,
      parkingCharges: cloned.parkingCharges,
      rentalSurcharge: baseConfig.rentalSurcharge,
      defaultRuleId: cloned.defaultRuleId,
    });

    const validation = validatePricingConfig(config);
    if (!validation.ok) throw new Error(validation.message);

    draft = await MaintenancePricingPlanVersion.create(
      versionDocumentFromConfig(
        config,
        String(plan._id),
        versionNumber,
        "draft",
        access.actorId
      )
    );
    plan.currentVersionNumber = versionNumber;
    createdDraft = true;
  }

  const baseConfig = versionToConfig(draft)!;
  const patch = input.version ?? {};
  const merged = configFromParts({
    _id: String(draft._id),
    planId: String(plan._id),
    name: patch.name ?? input.name ?? baseConfig.name,
    description: patch.description ?? input.description ?? baseConfig.description ?? "",
    version: draft.version,
    effectiveFrom: patch.effectiveFrom ?? input.effectiveFrom ?? baseConfig.effectiveFrom,
    effectiveTo:
      patch.effectiveTo !== undefined
        ? patch.effectiveTo
        : input.effectiveTo !== undefined
          ? input.effectiveTo
          : baseConfig.effectiveTo,
    rules: patch.rules ? patch.rules.map(normalizeRuleInput) : baseConfig.rules,
    parkingCharges: patch.parkingCharges
      ? patch.parkingCharges.map(normalizeParkingBand)
      : baseConfig.parkingCharges,
    rentalSurcharge: patch.rentalSurcharge
      ? normalizeRentalSurcharge(patch.rentalSurcharge, baseConfig.rentalSurcharge)
      : baseConfig.rentalSurcharge,
    defaultRuleId:
      patch.defaultRuleId !== undefined
        ? patch.defaultRuleId
        : baseConfig.defaultRuleId,
  });

  const validation = validatePricingConfig(merged);
  if (!validation.ok) {
    if (createdDraft) {
      await MaintenancePricingPlanVersion.deleteOne({ _id: draft._id });
      plan.currentVersionNumber = Math.max(1, (plan.currentVersionNumber ?? 1) - 1);
      await plan.save();
    }
    throw new Error(validation.message);
  }

  const updated = await MaintenancePricingPlanVersion.findOneAndUpdate(
    { _id: draft._id },
    {
      $set: {
        name: merged.name,
        description: merged.description,
        effectiveFrom: new Date(merged.effectiveFrom),
        effectiveTo: merged.effectiveTo ? new Date(merged.effectiveTo) : null,
        rules: merged.rules.map((rule) => ({
          ...rule,
          _id: rule._id,
          effectiveFrom: new Date(rule.effectiveFrom),
          effectiveTo: rule.effectiveTo ? new Date(rule.effectiveTo) : null,
        })),
        parkingCharges: merged.parkingCharges.map((band) => ({
          ...band,
          _id: band._id ?? new Types.ObjectId().toHexString(),
          parkingTypes: band.parkingTypes ?? null,
        })),
        rentalSurcharge: {
          enabled: merged.rentalSurcharge.enabled,
          mode: merged.rentalSurcharge.mode,
          percent: merged.rentalSurcharge.percent,
          fixedPaise: merged.rentalSurcharge.fixedPaise,
          basis: merged.rentalSurcharge.basis,
          effectiveFrom: new Date(merged.rentalSurcharge.effectiveFrom),
          effectiveTo: merged.rentalSurcharge.effectiveTo
            ? new Date(merged.rentalSurcharge.effectiveTo)
            : null,
        },
        defaultRuleId: merged.defaultRuleId,
      },
    },
    { new: true }
  ).lean();

  if (input.effectiveFrom || input.effectiveTo !== undefined) {
    plan.effectiveFrom = new Date(merged.effectiveFrom);
    plan.effectiveTo = merged.effectiveTo ? new Date(merged.effectiveTo) : null;
  }
  if (createdDraft) {
    plan.currentVersionNumber = merged.version;
  }
  await plan.save();

  const before = baseConfig!;
  const after = versionToConfig(updated)!;
  await writeAuditLog({
    societyId: access.societyId,
    actorId: access.actorId,
    action: "maintenance.pricing.plan_updated",
    entityType: "MaintenancePricingPlan",
    entityId: String(plan._id),
    before: {
      version: before.version,
      status: before.status,
      name: before.name,
      effectiveFrom: before.effectiveFrom,
      rules: before.rules.map((rule) => ({
        id: rule._id,
        name: rule.name,
        priority: rule.priority,
        amountMode: rule.amountMode,
        baseAmountPaise: rule.baseAmountPaise,
        perSqftRatePaise: rule.perSqftRatePaise,
        additionalChargePaise: rule.additionalChargePaise,
      })),
    },
    after: {
      version: after.version,
      status: after.status,
      name: after.name,
      effectiveFrom: after.effectiveFrom,
      ruleCount: after.rules.length,
      parkingBandCount: after.parkingCharges.length,
      rentalSurcharge: after.rentalSurcharge,
      warnings: validation.warnings,
      createdDraft: createdDraft,
    },
  });

  const versions = await findVersions(String(plan._id));
  return getPlanDetail(plan, versions);
}

export async function activatePricingPlan(
  planId: string,
  societyId: string,
  access: Access,
  versionId?: string
): Promise<PlanDetail> {
  const plan = await findPlan(planId, societyId);
  if (!plan) throw new Error("Pricing plan not found.");

  const versions = await findVersions(planId);
  const target = versionId
    ? versions.find((version) => String(version._id) === versionId)
    : versions.find((version) => version.status === "draft");

  if (!target) throw new Error("No draft pricing version is available to activate.");
  if (target.status !== "draft") throw new Error("Only draft versions can be activated.");

  const config = versionToConfig(target)!;
  const validation = validatePricingConfig(config);
  if (!validation.ok) throw new Error(validation.message);

  const previousActive = versions.find((version) => version.status === "active") ?? null;

  if (previousActive && String(previousActive._id) === String(target._id)) {
    throw new Error("This version is already active.");
  }

  if (previousActive) {
    await MaintenancePricingPlanVersion.updateOne(
      { _id: previousActive._id, planId: plan._id },
      { $set: { status: "superseded", deactivatedAt: new Date(), deactivatedBy: new Types.ObjectId(access.actorId) } }
    );
  }

  await MaintenancePricingPlanVersion.updateOne(
    { _id: target._id, planId: plan._id },
    {
      $set: {
        status: "active",
        activatedAt: new Date(),
        activatedBy: new Types.ObjectId(access.actorId),
        deactivatedAt: null,
        deactivatedBy: null,
      },
    }
  );

  plan.activeVersionId = target._id;
  plan.status = "active";
  plan.currentVersionNumber = target.version;
  plan.activatedAt = new Date();
  plan.activatedBy = new Types.ObjectId(access.actorId);
  plan.deactivatedAt = null;
  plan.deactivatedBy = null;
  await plan.save();

  await writeAuditLog({
    societyId: access.societyId,
    actorId: access.actorId,
    action: "maintenance.pricing.plan_activated",
    entityType: "MaintenancePricingPlan",
    entityId: String(plan._id),
    before: previousActive
      ? {
          versionId: String(previousActive._id),
          version: previousActive.version,
          status: previousActive.status,
        }
      : null,
    after: {
      versionId: String(target._id),
      version: target.version,
      status: "active",
      effectiveFrom: new Date(target.effectiveFrom).toISOString(),
      effectiveTo: target.effectiveTo ? new Date(target.effectiveTo).toISOString() : null,
      ruleCount: target.rules?.length ?? 0,
      warnings: validation.warnings,
    },
  });

  const updatedVersions = await findVersions(planId);
  return getPlanDetail(plan, updatedVersions);
}

export async function deactivatePricingPlan(
  planId: string,
  societyId: string,
  access: Access
): Promise<PlanDetail> {
  const plan = await findPlan(planId, societyId);
  if (!plan) throw new Error("Pricing plan not found.");

  const previousStatus = plan.status;
  const versions = await findVersions(planId);
  const active = plan.activeVersionId
    ? versions.find((version) => String(version._id) === String(plan.activeVersionId)) ?? null
    : null;

  plan.status = "inactive";
  plan.deactivatedAt = new Date();
  plan.deactivatedBy = new Types.ObjectId(access.actorId);
  await plan.save();

  if (active) {
    await MaintenancePricingPlanVersion.updateOne(
      { _id: active._id, planId: plan._id },
      {
        $set: {
          status: "inactive",
          deactivatedAt: new Date(),
          deactivatedBy: new Types.ObjectId(access.actorId),
        },
      }
    );
  }

  await writeAuditLog({
    societyId: access.societyId,
    actorId: access.actorId,
    action: "maintenance.pricing.plan_deactivated",
    entityType: "MaintenancePricingPlan",
    entityId: String(plan._id),
    before: { status: previousStatus, activeVersionId: toId(plan.activeVersionId) },
    after: { status: "inactive", activeVersionId: toId(plan.activeVersionId) },
  });

  const updatedVersions = await findVersions(planId);
  return getPlanDetail(plan, updatedVersions);
}

export async function deletePricingPlan(
  planId: string,
  societyId: string,
  access: Access
): Promise<void> {
  const plan = await findPlan(planId, societyId);
  if (!plan) throw new Error("Pricing plan not found.");

  const versions = await findVersions(planId);
  const versionIds = versions.map((version) => String(version._id));
  const referenced = await Bill.exists({
    societyId,
    pricingVersionId: { $in: versionIds },
  });

  if (referenced) {
    throw new Error("This pricing plan is used by generated bills and cannot be deleted. Deactivate it instead.");
  }

  await MaintenancePricingPlanVersion.deleteMany({ planId: plan._id });
  await MaintenancePricingPlan.deleteOne({ _id: plan._id, societyId });

  await writeAuditLog({
    societyId: access.societyId,
    actorId: access.actorId,
    action: "maintenance.pricing.plan_deleted",
    entityType: "MaintenancePricingPlan",
    entityId: String(plan._id),
    after: { versionIds, deleted: true },
  });
}

export async function getPricingPlanDetail(
  planId: string,
  societyId: string
): Promise<PlanDetail> {
  const plan = await findPlan(planId, societyId);
  if (!plan) throw new Error("Pricing plan not found.");
  const versions = await findVersions(planId);
  return getPlanDetail(plan, versions);
}

export async function previewPricingPlan(
  planId: string,
  societyId: string,
  options: { versionId?: string; calculationDate?: Date; includeFlats?: boolean } = {}
): Promise<{
  plan: PlanMeta;
  version: VersionMeta | null;
  preview: ReturnType<typeof buildPricingPreview> | null;
}> {
  const plan = await findPlan(planId, societyId);
  if (!plan) throw new Error("Pricing plan not found.");

  let version = options.versionId
    ? await MaintenancePricingPlanVersion.findOne({
        _id: options.versionId,
        planId: plan._id,
      }).lean()
    : await MaintenancePricingPlanVersion.findOne({
        planId: plan._id,
        status: "draft",
      })
          .sort({ version: -1 })
          .lean();

  if (!version) {
    version = await MaintenancePricingPlanVersion.findOne({
      planId: plan._id,
      status: { $in: ["active", "superseded"] },
    })
      .sort({ effectiveFrom: -1, version: -1 })
      .lean();
  }

  if (!version) return { plan: planMeta(plan), version: null, preview: null };

  const config = versionToConfig(version)!;
  const flats = await buildFlatInputs(societyId);
  const preview = buildPricingPreview(config, flats, {
    calculationDate: options.calculationDate ?? new Date(),
    planId: String(plan._id),
    planVersionId: String(version._id),
    planVersion: version.version,
  });

  return {
    plan: planMeta(plan),
    version: versionMeta(version),
    preview: options.includeFlats === false ? null : preview,
  };
}

export async function getPricingMatchedFlats(
  planId: string,
  societyId: string,
  options: { versionId?: string; ruleId?: string; calculationDate?: Date } = {}
): Promise<{
  plan: PlanMeta;
  version: VersionMeta | null;
  ruleId: string | null;
  summary: {
    totalFlats: number;
    matchedFlats: number;
    noMatchFlats: number;
    multipleMatchFlats: number;
  } | null;
  flats: Array<{
    flat: PreviewFlat;
    calculation: PricingCalculation;
    status: string;
  }>;
}> {
  const result = await previewPricingPlan(planId, societyId, {
    versionId: options.versionId,
    includeFlats: true,
    calculationDate: options.calculationDate,
  });

  if (!result.preview) {
    return {
      plan: result.plan,
      version: result.version,
      ruleId: options.ruleId ?? null,
      summary: null,
      flats: [],
    };
  }

  const filtered = options.ruleId
    ? result.preview.flats.filter(
        (entry) =>
          entry.calculation.appliedRuleId === options.ruleId ||
          entry.calculation.matchedRuleIds.includes(options.ruleId!)
      )
    : result.preview.flats;

  return {
    plan: result.plan,
    version: result.version,
    ruleId: options.ruleId ?? null,
    summary: {
      totalFlats: result.preview.totalFlats,
      matchedFlats: result.preview.matchedFlats,
      noMatchFlats: result.preview.noMatchFlats,
      multipleMatchFlats: result.preview.multipleMatchFlats,
    },
    flats: filtered.map((entry) => ({
      flat: entry.flat,
      calculation: entry.calculation,
      status: entry.status,
    })),
  };
}

function ruleDto(rule: PricingRule) {
  return {
    ...rule,
    effectiveFrom: new Date(rule.effectiveFrom).toISOString(),
    effectiveTo: rule.effectiveTo ? new Date(rule.effectiveTo).toISOString() : null,
  };
}

export async function createPricingRule(
  planId: string,
  societyId: string,
  input: Record<string, any>,
  access: Access
): Promise<{ rule: PricingRule; versionId: string; version: number; plan: PlanMeta }> {
  const plan = await findPlan(planId, societyId);
  if (!plan) throw new Error("Pricing plan not found.");

  const draft = await ensureDraftVersion(plan, access);
  const baseConfig = versionToConfig(draft)!;
  const rule = normalizeRuleInput(input);
  const rules = [...baseConfig.rules, rule];
  const merged = configFromParts({
    _id: String(draft._id),
    planId: String(plan._id),
    name: baseConfig.name,
    description: baseConfig.description,
    version: draft.version,
    effectiveFrom: baseConfig.effectiveFrom,
    effectiveTo: baseConfig.effectiveTo,
    rules,
    parkingCharges: baseConfig.parkingCharges,
    rentalSurcharge: baseConfig.rentalSurcharge,
    defaultRuleId: baseConfig.defaultRuleId,
  });

  const validation = validatePricingConfig(merged);
  if (!validation.ok) throw new Error(validation.message);

  await MaintenancePricingPlanVersion.updateOne(
    { _id: draft._id, planId: plan._id },
    { $set: { rules: rules.map((item) => ({ ...item, effectiveFrom: new Date(item.effectiveFrom), effectiveTo: item.effectiveTo ? new Date(item.effectiveTo) : null })) } }
  );

  await writeAuditLog({
    societyId: access.societyId,
    actorId: access.actorId,
    action: "maintenance.pricing.rule_created",
    entityType: "MaintenancePricingRule",
    entityId: rule._id,
    after: {
      planId: String(plan._id),
      versionId: String(draft._id),
      version: draft.version,
      rule: ruleDto(rule),
      warnings: validation.warnings,
    },
  });

  return {
    rule: ruleDto(rule),
    versionId: String(draft._id),
    version: draft.version,
    plan: planMeta(plan),
  };
}

export async function updatePricingRule(
  planId: string,
  societyId: string,
  ruleId: string,
  input: Record<string, any>,
  access: Access
): Promise<{ rule: PricingRule; versionId: string; version: number; plan: PlanMeta }> {
  const plan = await findPlan(planId, societyId);
  if (!plan) throw new Error("Pricing plan not found.");

  const draft = await ensureDraftVersion(plan, access);
  const baseConfig = versionToConfig(draft)!;
  const index = await findDraftRuleIndex(plan, draft, baseConfig.rules, ruleId);
  if (index < 0) throw new Error("Pricing rule not found.");
  const draftRuleId = baseConfig.rules[index]._id;

  const updatedRule = normalizeRuleInput({
    ...baseConfig.rules[index],
    ...input,
    _id: draftRuleId,
  });
  const rules = baseConfig.rules.map((rule, ruleIndex) =>
    ruleIndex === index ? updatedRule : rule
  );
  const merged = configFromParts({
    _id: String(draft._id),
    planId: String(plan._id),
    name: baseConfig.name,
    description: baseConfig.description,
    version: draft.version,
    effectiveFrom: baseConfig.effectiveFrom,
    effectiveTo: baseConfig.effectiveTo,
    rules,
    parkingCharges: baseConfig.parkingCharges,
    rentalSurcharge: baseConfig.rentalSurcharge,
    defaultRuleId: baseConfig.defaultRuleId,
  });

  const validation = validatePricingConfig(merged);
  if (!validation.ok) throw new Error(validation.message);

  await MaintenancePricingPlanVersion.updateOne(
    { _id: draft._id, planId: plan._id },
    { $set: { rules: rules.map((item) => ({ ...item, effectiveFrom: new Date(item.effectiveFrom), effectiveTo: item.effectiveTo ? new Date(item.effectiveTo) : null })) } }
  );

  await writeAuditLog({
    societyId: access.societyId,
    actorId: access.actorId,
    action: "maintenance.pricing.rule_updated",
    entityType: "MaintenancePricingRule",
    entityId: draftRuleId,
    before: ruleDto(baseConfig.rules[index]),
    after: ruleDto(updatedRule),
  });

  return {
    rule: ruleDto(updatedRule),
    versionId: String(draft._id),
    version: draft.version,
    plan: planMeta(plan),
  };
}

export async function deletePricingRule(
  planId: string,
  societyId: string,
  ruleId: string,
  access: Access
): Promise<{ versionId: string; version: number; plan: PlanMeta }> {
  const plan = await findPlan(planId, societyId);
  if (!plan) throw new Error("Pricing plan not found.");

  const draft = await ensureDraftVersion(plan, access);
  const baseConfig = versionToConfig(draft)!;
  const index = await findDraftRuleIndex(plan, draft, baseConfig.rules, ruleId);
  if (index < 0) throw new Error("Pricing rule not found.");

  const removed = baseConfig.rules[index];
  const draftRuleId = removed._id;
  const rules = baseConfig.rules.filter((rule) => rule._id !== draftRuleId);
  const merged = configFromParts({
    _id: String(draft._id),
    planId: String(plan._id),
    name: baseConfig.name,
    description: baseConfig.description,
    version: draft.version,
    effectiveFrom: baseConfig.effectiveFrom,
    effectiveTo: baseConfig.effectiveTo,
    rules,
    parkingCharges: baseConfig.parkingCharges,
    rentalSurcharge: baseConfig.rentalSurcharge,
    defaultRuleId: baseConfig.defaultRuleId === draftRuleId ? null : baseConfig.defaultRuleId,
  });

  const validation = validatePricingConfig(merged);
  if (!validation.ok) throw new Error(validation.message);

  await MaintenancePricingPlanVersion.updateOne(
    { _id: draft._id, planId: plan._id },
    {
      $set: {
        rules: rules.map((item) => ({
          ...item,
          effectiveFrom: new Date(item.effectiveFrom),
          effectiveTo: item.effectiveTo ? new Date(item.effectiveTo) : null,
        })),
        defaultRuleId: merged.defaultRuleId,
      },
    }
  );

  await writeAuditLog({
    societyId: access.societyId,
    actorId: access.actorId,
    action: "maintenance.pricing.rule_deleted",
    entityType: "MaintenancePricingRule",
    entityId: draftRuleId,
    before: ruleDto(removed),
    after: { ruleCount: rules.length, defaultRuleId: merged.defaultRuleId },
  });

  return { versionId: String(draft._id), version: draft.version, plan: planMeta(plan) };
}

export async function resolvePricingForFlat(
  societyId: string,
  flat: FlatPricingInput,
  onDate: Date,
  pricingPlanId?: string
): Promise<{
  planId: string;
  planName: string;
  versionId: string;
  versionNumber: number;
  calculation: PricingCalculation;
  config: PricingPlanConfig;
} | null> {
  const plan = await MaintenancePricingPlan.findOne({
    societyId,
    status: "active",
    ...(pricingPlanId ? { _id: pricingPlanId } : {}),
  })
    .sort({ updatedAt: -1 })
    .lean();
  if (!plan) return null;

  const version = await MaintenancePricingPlanVersion.findOne({
    planId: plan._id,
    status: { $in: ["active", "superseded"] },
    effectiveFrom: { $lte: onDate },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: onDate } }],
  })
    .sort({ effectiveFrom: -1, version: -1 })
    .lean();

  if (!version) return null;

  const config = versionToConfig(version)!;
  const calculation = calculateFlatMaintenance(flat, config, {
    calculationDate: onDate,
    planId: String(plan._id),
    planVersionId: String(version._id),
    planVersion: version.version,
  });

  return {
    planId: String(plan._id),
    planName: plan.name,
    versionId: String(version._id),
    versionNumber: version.version,
    calculation,
    config,
  };
}

export async function resolvePricingForFlatDocument(
  societyId: string,
  flat: any,
  onDate: Date,
  pricingPlanId?: string
): Promise<{
  planId: string;
  planName: string;
  versionId: string;
  versionNumber: number;
  calculation: PricingCalculation;
  config: PricingPlanConfig;
} | null> {
  const building = await Building.findById(flat.buildingId).select("name").lean();
  const wing = await Wing.findById(flat.wingId).select("name").lean();
  const area =
    flat.carpetArea !== null && flat.carpetArea !== undefined
      ? Number(flat.carpetArea)
      : flat.builtupArea !== null && flat.builtupArea !== undefined
        ? Number(flat.builtupArea)
        : null;

  const input: FlatPricingInput = {
    flatId: String(flat._id),
    flatNumber: flat.number,
    bhkType: flat.bhkType,
    areaSqft: area && area >= 0 ? area : null,
    carpetAreaSqft: flat.carpetArea !== null && flat.carpetArea !== undefined ? Number(flat.carpetArea) : null,
    builtupAreaSqft: flat.builtupArea !== null && flat.builtupArea !== undefined ? Number(flat.builtupArea) : null,
    parkingAvailable: Boolean(flat.parkingAvailable ?? false),
    parkingSlots: Number(flat.parkingSlots ?? 0),
    parkingType: flat.parkingType ?? null,
    occupancyStatus: (["owner_occupied", "rented", "vacant", "unknown"] as const).includes(
      flat.occupancyStatus as any
    )
      ? (flat.occupancyStatus as FlatPricingInput["occupancyStatus"])
      : "unknown",
    buildingId: String(flat.buildingId),
    wingId: String(flat.wingId),
    buildingName: building?.name ?? null,
    wingName: wing?.name ?? null,
  };

  return resolvePricingForFlat(societyId, input, onDate, pricingPlanId);
}
