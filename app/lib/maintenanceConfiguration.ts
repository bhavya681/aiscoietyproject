import MaintenanceConfiguration from "@/app/models/MaintenanceConfiguration";

/** Resolves the most specific rate, preserving the selected effective-date snapshot. */
export async function resolveMaintenanceConfiguration(input: { societyId: string; flatId: string; wingId: string; buildingId: string; bhkType: string; onDate?: Date }) {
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
    if (match) return match;
  }
  return null;
}
