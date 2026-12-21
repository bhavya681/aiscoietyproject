import type { ClientSession } from "mongoose";
import Building from "@/app/models/Building";
import Wing from "@/app/models/Wing";
import Flat from "@/app/models/Flat";
import MaintenanceConfiguration from "@/app/models/MaintenanceConfiguration";
import StructureSetupOperation from "@/app/models/StructureSetupOperation";
import { connectDB } from "@/app/lib/mongodb";
import { runInTransaction } from "@/app/lib/dbTransaction";
import { writeAuditLog } from "@/app/lib/audit";
import { rupeesToPaise } from "@/app/lib/money";

export const MAX_SETUP_ROWS = 5000;

export type SetupRow = {
  buildingName: string;
  wingName: string;
  flatNumber: string;
  bhkType: string;
  carpetArea?: number | null;
  builtupArea?: number | null;
  buildingDetails?: string;
  wingDetails?: string;
  floor?: string;
  parking?: string;
  occupancyStatus?: string;
  parkingAvailable?: boolean;
  parkingSlots?: number;
  parkingType?: string;
  parkingNumber?: string;
  ownerName?: string;
  ownerPhone?: string;
  tenantName?: string;
  tenantPhone?: string;
  maintenanceEnabled?: boolean;
  maintenanceCalculationType?: "fixed" | "per_sqft";
  maintenanceAreaBasis?: "carpet" | "builtup";
  maintenanceAmount?: number | null;
  maintenanceParkingChargePerSlot?: number | null;
  maintenanceRentalSurchargePercent?: number | null;
  maintenanceEffectiveFrom?: string | null;
};

export type PreviewRow = SetupRow & {
  rowNumber: number;
  action: "create" | "reuse" | "invalid" | "duplicate";
  errors: string[];
};

type QuickWing = {
  name: string;
  floors: number;
  startFloor?: number;
  flatsPerFloor: number;
  flatPrefix?: string;
  flatSuffix?: string;
  customNumbers?: string;
  excludedFloors?: string;
  excludedNumbers?: string;
  bhkType?: string;
  carpetArea?: number | string;
  builtupArea?: number | string;
  occupancyStatus?: string;
  parkingAvailable?: boolean | string;
  parkingSlots?: number | string;
  parkingType?: string;
};

type QuickBuilding = { name: string; details?: string; wings: QuickWing[] };

function text(value: unknown, max = 120): string {
  return typeof value === "string" ? value.trim().slice(0, max) : value == null ? "" : String(value).trim().slice(0, max);
}

function key(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function exactInsensitive(value: string): RegExp {
  return new RegExp(`^${value.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
}

function numberValue(value: unknown): number | null {
  if (value === "" || value === null || value === undefined) return null;
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 ? result : null;
}

function optionalNumber(value: unknown): number | null {
  return text(value, 40) ? numberValue(value) : null;
}

function booleanValue(value: unknown): boolean {
  return /^(1|true|yes|y)$/i.test(text(value, 20));
}

export function normalizeRows(input: unknown): SetupRow[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, MAX_SETUP_ROWS + 1).map((raw) => {
    const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    return {
      buildingName: text(row.buildingName ?? row.building ?? row["Building Name"]),
      wingName: text(row.wingName ?? row.wing ?? row["Wing Name"], 80),
      flatNumber: text(row.flatNumber ?? row.number ?? row.flat ?? row["Flat Number"], 40),
      bhkType: text(row.bhkType ?? row.bhk ?? row["BHK Type"], 30) || "2 BHK",
      carpetArea: numberValue(row.carpetArea ?? row.area ?? row["Carpet Area"]),
      builtupArea: numberValue(row.builtupArea ?? row["Built-up Area"] ?? row["Builtup Area"]),
      buildingDetails: text(row.buildingDetails ?? row["Building Details"], 500),
      wingDetails: text(row.wingDetails ?? row["Wing Details"], 500),
      floor: text(row.floor ?? row.floorLabel ?? row.Floor, 30),
      parking: text(row.parking ?? row["Parking Number"], 80),
      parkingNumber: text(row.parkingNumber ?? row.parking ?? row["Parking Number"], 80) || undefined,
      occupancyStatus: text(row.occupancyStatus ?? row["Occupancy Status"], 30) || "unknown",
      parkingAvailable: /^(1|true|yes|y)$/i.test(text(row.parkingAvailable ?? row["Parking Available"], 20)),
      parkingSlots: numberValue(row.parkingSlots ?? row["Parking Slots"]) ?? 0,
      parkingType: text(row.parkingType ?? row["Parking Type"], 30) || undefined,
      ownerName: text(row.ownerName ?? row["Owner Name"], 120),
      ownerPhone: text(row.ownerPhone ?? row["Owner Phone"], 40),
      tenantName: text(row.tenantName ?? row["Tenant Name"], 120),
      tenantPhone: text(row.tenantPhone ?? row["Tenant Phone"], 40),
      maintenanceEnabled: booleanValue(row.maintenanceEnabled ?? row["Maintenance Enabled"]) || Boolean(text(row.maintenanceAmount ?? row["Maintenance Amount"], 40)),
      maintenanceCalculationType: text(row.maintenanceCalculationType ?? row["Maintenance Calculation Type"], 20) === "per_sqft" ? "per_sqft" : "fixed",
      maintenanceAreaBasis: text(row.maintenanceAreaBasis ?? row["Maintenance Area Basis"], 20) === "builtup" ? "builtup" : "carpet",
      maintenanceAmount: optionalNumber(row.maintenanceAmount ?? row["Maintenance Amount"]),
      maintenanceParkingChargePerSlot: optionalNumber(row.maintenanceParkingChargePerSlot ?? row["Maintenance Parking Charge"] ?? row["Maintenance Parking Charge Per Slot"]),
      maintenanceRentalSurchargePercent: optionalNumber(row.maintenanceRentalSurchargePercent ?? row["Maintenance Rental Surcharge"] ?? row["Maintenance Rental Surcharge (%)"]),
      maintenanceEffectiveFrom: text(row.maintenanceEffectiveFrom ?? row["Maintenance Effective From"], 30) || null,
    };
  });
}

function csvSet(value: unknown): Set<string> {
  return new Set(text(value, 1000).split(",").map((item) => item.trim()).filter(Boolean).map(key));
}

export function buildQuickRows(buildings: unknown): SetupRow[] {
  if (!Array.isArray(buildings)) return [];
  const rows: SetupRow[] = [];
  for (const rawBuilding of buildings as QuickBuilding[]) {
    const buildingName = text(rawBuilding?.name);
    if (!buildingName || !Array.isArray(rawBuilding?.wings)) continue;
    for (const wing of rawBuilding.wings) {
      const wingName = text(wing?.name, 80);
      if (!wingName) continue;
      const customNumbers = text(wing.customNumbers, 5000).split(",").map((item) => item.trim()).filter(Boolean);
      const floors = Math.min(Math.max(Math.floor(Number(wing.floors) || 0), 0), 500);
      const flatsPerFloor = Math.min(Math.max(Math.floor(Number(wing.flatsPerFloor) || 0), 0), 500);
      const startFloor = Number.isFinite(Number(wing.startFloor)) ? Number(wing.startFloor) : 1;
      const excludedFloors = csvSet(wing.excludedFloors);
      const excludedNumbers = csvSet(wing.excludedNumbers);
      const bhkType = text(wing.bhkType, 30) || "2 BHK";
      const area = numberValue(wing.carpetArea);
      const builtupArea = numberValue(wing.builtupArea);
      const occupancyStatus = text(wing.occupancyStatus, 30) || "unknown";
      const parkingAvailable = /^(1|true|yes|y)$/i.test(text(wing.parkingAvailable, 20));
      const parkingSlots = numberValue(wing.parkingSlots) ?? 0;
      const parkingType = text(wing.parkingType, 30) || undefined;
      const prefix = text(wing.flatPrefix, 20);
      const suffix = text(wing.flatSuffix, 20);
      if (customNumbers.length) {
        for (const flatNumber of customNumbers) {
          if (!excludedNumbers.has(key(flatNumber))) rows.push({ buildingName, wingName, flatNumber: `${prefix}${flatNumber}${suffix}`, bhkType, carpetArea: area, builtupArea, occupancyStatus, parkingAvailable, parkingSlots, parkingType, buildingDetails: text(rawBuilding.details, 500) });
        }
        continue;
      }
      for (let floorIndex = 0; floorIndex < floors; floorIndex += 1) {
        const floor = startFloor + floorIndex;
        const floorLabel = String(floor);
        if (excludedFloors.has(key(floorLabel))) continue;
        for (let unit = 1; unit <= flatsPerFloor; unit += 1) {
          const flatNumber = `${prefix}${floor}${String(unit).padStart(2, "0")}${suffix}`;
          if (excludedNumbers.has(key(flatNumber))) continue;
          rows.push({ buildingName, wingName, flatNumber, bhkType, carpetArea: area, builtupArea, occupancyStatus, parkingAvailable, parkingSlots, parkingType, floor: floorLabel, buildingDetails: text(rawBuilding.details, 500) });
        }
      }
    }
  }
  return rows.slice(0, MAX_SETUP_ROWS + 1);
}

export async function previewRows(societyId: string, input: unknown): Promise<{ rows: PreviewRow[]; summary: Record<string, number> }> {
  await connectDB();
  const [buildings, wings, flats] = await Promise.all([
    Building.find({ societyId }).select("_id name").lean(),
    Wing.find({ societyId }).select("_id buildingId name").lean(),
    Flat.find({ societyId }).select("_id buildingId wingId number").lean(),
  ]);
  const buildingMap = new Map(buildings.map((item) => [key(item.name), String(item._id)]));
  const wingMap = new Map(wings.map((item) => [`${String(item.buildingId)}:${key(item.name)}`, String(item._id)]));
  const flatSet = new Set(flats.map((item) => `${String(item.wingId)}:${key(item.number)}`));
  const seen = new Set<string>();
  const rows: PreviewRow[] = [];
  for (const [index, row] of normalizeRows(input).entries()) {
    const errors: string[] = [];
    if (!row.buildingName) errors.push("Building name is required.");
    if (!row.wingName) errors.push("Wing name is required.");
    if (!row.flatNumber) errors.push("Flat number is required.");
    if (row.flatNumber.length > 40) errors.push("Flat number is too long.");
    const buildingId = buildingMap.get(key(row.buildingName));
    const wingId = buildingId ? wingMap.get(`${buildingId}:${key(row.wingName)}`) : undefined;
    const identity = `${key(row.buildingName)}|${key(row.wingName)}|${key(row.flatNumber)}`;
    const duplicate = seen.has(identity);
    seen.add(identity);
    if (duplicate) errors.push("Duplicate row in this upload/setup.");
    const maintenanceRequested = Boolean(row.maintenanceEnabled || row.maintenanceAmount !== null && row.maintenanceAmount !== undefined);
    if (maintenanceRequested) {
      if (row.maintenanceAmount === null || row.maintenanceAmount === undefined || !Number.isFinite(row.maintenanceAmount) || row.maintenanceAmount < 0) errors.push("Maintenance amount must be a non-negative number when maintenance is enabled.");
      if (row.maintenanceCalculationType === "per_sqft") {
        const selectedArea = row.maintenanceAreaBasis === "builtup" ? row.builtupArea : row.carpetArea;
        if (selectedArea === null || selectedArea === undefined || selectedArea <= 0) errors.push(`A ${row.maintenanceAreaBasis} area is required for per-square-foot maintenance.`);
      }
      if (row.maintenanceParkingChargePerSlot !== null && row.maintenanceParkingChargePerSlot !== undefined && (!Number.isFinite(row.maintenanceParkingChargePerSlot) || row.maintenanceParkingChargePerSlot < 0)) errors.push("Maintenance parking charge must be non-negative.");
      if (row.maintenanceRentalSurchargePercent !== null && row.maintenanceRentalSurchargePercent !== undefined && (!Number.isFinite(row.maintenanceRentalSurchargePercent) || row.maintenanceRentalSurchargePercent < 0 || row.maintenanceRentalSurchargePercent > 100)) errors.push("Maintenance rental surcharge must be between 0 and 100%.");
      if (row.maintenanceEffectiveFrom && Number.isNaN(new Date(row.maintenanceEffectiveFrom).getTime())) errors.push("Maintenance effective date is invalid.");
    }
    const action: PreviewRow["action"] = errors.length ? (duplicate ? "duplicate" : "invalid") : wingId && flatSet.has(`${wingId}:${key(row.flatNumber)}`) ? "reuse" : "create";
    rows.push({ ...row, rowNumber: index + 1, action, errors });
  }
  const summary = rows.reduce<Record<string, number>>((acc, row) => { acc[row.action] = (acc[row.action] ?? 0) + 1; return acc; }, {});
  return { rows, summary };
}

export async function executeSetup(operationId: string, societyId: string, actorId: string, overrideInput?: unknown): Promise<Record<string, unknown>> {
  await connectDB();
  const operation = await StructureSetupOperation.findOne({ _id: operationId, societyId });
  if (!operation) throw new Error("Setup preview was not found or has expired.");
  if (operation.status === "completed") return (operation.result ?? {}) as Record<string, unknown>;
  if (operation.status !== "preview") throw new Error("This setup is already being processed.");
  const mode = operation.mode as "all_or_nothing" | "valid_only";
  const rows = overrideInput === undefined ? operation.rows as unknown as PreviewRow[] : (await previewRows(societyId, overrideInput)).rows;
  const invalid = rows.filter((row) => row.action === "invalid" || row.action === "duplicate");
  if (mode === "all_or_nothing" && invalid.length) throw new Error("Fix all invalid or duplicate rows before confirming this setup.");
  const candidates = rows.filter((row) => row.action === "create" || row.action === "reuse");
  const claimed = await StructureSetupOperation.findOneAndUpdate({ _id: operationId, societyId, status: "preview" }, { $set: { status: "running" } }, { new: true });
  if (!claimed) throw new Error("This setup is already being processed or has already completed.");
  const createdBuildingIds: string[] = [];
  const createdWingIds: string[] = [];
  const createdFlatIds: string[] = [];
  const createdMaintenanceConfigurationIds: string[] = [];
  let executionSession: ClientSession | null | undefined;
  try {
    const result = await runInTransaction(async (session) => {
    executionSession = session;
    const buildingIds = new Map<string, string>();
    const wingIds = new Map<string, string>();
    let buildingsCreated = 0; let wingsCreated = 0; let flatsCreated = 0; let reused = 0;
    for (const row of candidates) {
      const buildingKey = key(row.buildingName);
      let buildingId = buildingIds.get(buildingKey);
      if (!buildingId) {
        const query = Building.findOne({ societyId, name: exactInsensitive(row.buildingName) }); if (session) query.session(session);
        let building = await query;
        if (!building) { building = new Building({ societyId, name: row.buildingName, details: row.buildingDetails ?? "" }); await building.save(session ? { session } : undefined); createdBuildingIds.push(String(building._id)); buildingsCreated += 1; await writeAuditLog({ societyId, actorId, action: "building.created", entityType: "Building", entityId: String(building._id), after: { name: building.name, source: operation.source } }, session); }
        buildingId = String(building._id); buildingIds.set(buildingKey, buildingId);
      }
      const wingKey = `${buildingId}:${key(row.wingName)}`;
      let wingId = wingIds.get(wingKey);
      if (!wingId) {
        const query = Wing.findOne({ societyId, buildingId, name: exactInsensitive(row.wingName) }); if (session) query.session(session);
        let wing = await query;
        if (!wing) { wing = new Wing({ societyId, buildingId, name: row.wingName, details: row.wingDetails ?? "" }); await wing.save(session ? { session } : undefined); createdWingIds.push(String(wing._id)); wingsCreated += 1; await writeAuditLog({ societyId, actorId, action: "wing.created", entityType: "Wing", entityId: String(wing._id), after: { name: wing.name, buildingId, source: operation.source } }, session); }
        wingId = String(wing._id); wingIds.set(wingKey, wingId);
      }
      const flatQuery = Flat.findOne({ societyId, wingId, number: row.flatNumber }); if (session) flatQuery.session(session);
      const existing = await flatQuery;
      let flat = existing;
      if (flat) {
        reused += 1;
      } else {
        flat = new Flat({ societyId, buildingId, wingId, number: row.flatNumber, bhkType: row.bhkType || "2 BHK", carpetArea: row.carpetArea ?? null, builtupArea: row.builtupArea ?? null, occupancyStatus: ["owner_occupied", "rented", "vacant", "unknown"].includes(row.occupancyStatus ?? "") ? row.occupancyStatus : "unknown", parkingAvailable: Boolean(row.parkingAvailable ?? false), parkingSlots: Number(row.parkingSlots ?? 0), parkingType: ["open", "covered", "stilt", "basement", "secured", "other"].includes(row.parkingType ?? "") ? row.parkingType : null, parkingNumber: row.parkingNumber ?? null, status: "vacant" });
        await flat.save(session ? { session } : undefined); createdFlatIds.push(String(flat._id)); flatsCreated += 1;
        await writeAuditLog({ societyId, actorId, action: "flat.created", entityType: "Flat", entityId: String(flat._id), after: { number: flat.number, buildingId, wingId, bhkType: flat.bhkType, source: operation.source } }, session);
      }

      const maintenanceRequested = Boolean(row.maintenanceEnabled || row.maintenanceAmount !== null && row.maintenanceAmount !== undefined);
      if (maintenanceRequested) {
        const amountPaise = rupeesToPaise(row.maintenanceAmount ?? 0);
        const effectiveFrom = row.maintenanceEffectiveFrom ? new Date(row.maintenanceEffectiveFrom) : new Date();
        const [configuration] = await MaintenanceConfiguration.create([{
          societyId,
          scope: "flat",
          scopeId: flat._id,
          bhkType: row.bhkType || flat.bhkType || "2 BHK",
          calculationType: row.maintenanceCalculationType === "per_sqft" ? "per_sqft" : "fixed",
          areaBasis: row.maintenanceAreaBasis === "builtup" ? "builtup" : "carpet",
          amountPaise,
          parkingChargePerSlotPaise: rupeesToPaise(row.maintenanceParkingChargePerSlot ?? 0),
          rentalSurchargePercent: row.maintenanceRentalSurchargePercent ?? 0,
          effectiveFrom,
          effectiveTo: null,
          configuredBy: actorId,
        }], { session: session ?? undefined });
        createdMaintenanceConfigurationIds.push(String(configuration._id));
        await writeAuditLog({ societyId, actorId, action: "maintenance.configuration.created", entityType: "MaintenanceConfiguration", entityId: String(configuration._id), after: { scope: "flat", scopeId: String(flat._id), bhkType: configuration.bhkType, calculationType: configuration.calculationType, areaBasis: configuration.areaBasis, amountPaise: configuration.amountPaise, source: operation.source } }, session);
      }
    }
    const output = { buildingsCreated, wingsCreated, flatsCreated, reused, skipped: rows.length - candidates.length };
    await StructureSetupOperation.updateOne({ _id: operationId }, { $set: { status: "completed", result: output, summary: output, completedAt: new Date() } }, session ? { session } : undefined);
    await writeAuditLog({ societyId, actorId, action: "structure.setup.completed", entityType: "StructureSetupOperation", entityId: operationId, after: output }, session);
      return output;
    });
    return result;
  } catch (error) {
    if (executionSession === null) {
      // Standalone MongoDB has no transaction support. Remove only documents
      // created by this operation so a failed fallback cannot leave a partial
      // hierarchy behind or touch pre-existing assignments/billing data.
      if (createdFlatIds.length) await Flat.deleteMany({ _id: { $in: createdFlatIds }, societyId });
      if (createdMaintenanceConfigurationIds.length) await MaintenanceConfiguration.deleteMany({ _id: { $in: createdMaintenanceConfigurationIds }, societyId });
      if (createdWingIds.length) await Wing.deleteMany({ _id: { $in: createdWingIds }, societyId });
      if (createdBuildingIds.length) await Building.deleteMany({ _id: { $in: createdBuildingIds }, societyId });
    }
    await StructureSetupOperation.updateOne({ _id: operationId, societyId, status: "running" }, { $set: { status: "failed", validationErrors: [{ message: error instanceof Error ? error.message : "Setup failed." }] } });
    throw error;
  }
}

