import MaintenanceConfiguration from "@/app/models/MaintenanceConfiguration";

/** Resolves the most specific rate, preserving the selected effective-date snapshot. */
export async function resolveMaintenanceConfiguration(input: { societyId: string; flatId: string; wingId: string; buildingId: string; bhkType: string; carpetAreaSqft?: number | null; builtupAreaSqft?: number | null; parkingAvailable?: boolean; parkingSlots?: number; occupancyStatus?: string; onDate?: Date }) {
  const onDate = input.onDate ?? new Date();
  const rows = await MaintenanceConfiguration.find({ societyId: input.societyId, bhkType: input.bhkType, effectiveFrom: { $lte: onDate }, $or: [{ effectiveTo: null }, { effectiveTo: { $gt: onDate } }] }).sort({ effectiveFrom: -1 }).lean();
  const priority: Array<{ scope: string; scopeId: string | null }> = [
    { scope: "flat", scopeId: input.flatId },
    { scope: "wing", scopeId: input.wingId },
    { scope: "building", scopeId: input.buildingId },
    { scope: "society", scopeId: null },
  ];
  for (const option of priority) {
    const match = rows.find((row) => row.scope === option.scope && String(row.scopeId ?? "") === String(option.scopeId ?? ""));
    if (match) {
      const area = match.areaBasis === "builtup" ? input.builtupAreaSqft : input.carpetAreaSqft;
      const baseAmountPaise = match.calculationType === "per_sqft"
        ? area == null ? 0 : Math.round(Number(match.amountPaise) * Number(area))
        : Number(match.amountPaise);
      const parkingChargePaise = input.parkingAvailable
        ? Number(match.parkingChargePerSlotPaise ?? 0) * Math.max(0, Number(input.parkingSlots ?? 0))
        : 0;
      const rentalBasePaise = baseAmountPaise + parkingChargePaise;
      const rentalSurchargePaise = input.occupancyStatus === "rented"
        ? Math.round(rentalBasePaise * Number(match.rentalSurchargePercent ?? 0) / 100)
        : 0;
      return {
        ...match,
        amountPaise: rentalBasePaise + rentalSurchargePaise,
        configuredRatePaise: Number(match.amountPaise),
        calculatedAreaSqft: area ?? null,
        parkingChargePaise,
        rentalSurchargePaise,
      };
    }
  }
  return null;
}
