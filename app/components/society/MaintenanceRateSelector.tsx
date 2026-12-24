"use client";

import { useMemo, useState } from "react";

type PropertyFlat = {
  bhkType: string;
  carpetArea?: number | null;
  builtupArea?: number | null;
};

export type MaintenanceRule = {
  _id?: string;
  name?: string;
  priority?: number;
  enabled?: boolean;
  amountMode?: "fixed" | "per_sqft";
  baseAmountPaise?: number;
  perSqftRatePaise?: number;
  additionalChargePaise?: number;
  conditions?: {
    flatType?: string | string[] | "any" | null;
    areaBasis?: "carpet" | "builtup" | null;
    areaMin?: number | null;
    areaMax?: number | null;
    parkingAvailable?: boolean | "any" | null;
    occupancy?: string | null;
  };
};

type AreaOption = {
  key: string;
  value: number;
  basis: "carpet" | "builtup";
};

export type MaintenanceRateSelection = {
  propertyType: string;
  area: number;
  areaBasis: "carpet" | "builtup";
  parking: "yes" | "no";
};

export default function MaintenanceRateSelector({
  flats,
  rules,
  legacyRates,
  propertyTypes: configuredPropertyTypes = [],
  onSelect,
  onEdit,
  onDelete,
}: {
  flats: PropertyFlat[];
  rules: MaintenanceRule[];
  legacyRates: Array<{ bhkType: string; amountPaise: number }>;
  propertyTypes?: string[];
  onSelect: (selection: MaintenanceRateSelection) => void;
  onEdit?: (rule: MaintenanceRule, selection: MaintenanceRateSelection) => void;
  onDelete?: (rule: MaintenanceRule, selection: MaintenanceRateSelection) => void;
}) {
  const [openType, setOpenType] = useState<string | null>(null);
  const [openSize, setOpenSize] = useState<string | null>(null);

  const propertyTypes = useMemo(() => {
    const values = new Set<string>();
    for (const flat of flats) {
      if (flat.bhkType?.trim()) values.add(flat.bhkType.trim());
    }
    for (const type of configuredPropertyTypes) {
      if (type.trim()) values.add(type.trim());
    }
    for (const rule of rules) {
      const configured = rule.conditions?.flatType;
      const types = configured && configured !== "any" ? (Array.isArray(configured) ? configured : [configured]) : [];
      for (const type of types) if (type.trim()) values.add(type.trim());
    }
    return Array.from(values).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [flats, configuredPropertyTypes, rules]);

  const areasByType = useMemo(() => {
    const result = new Map<string, AreaOption[]>();
    for (const flat of flats) {
      const type = flat.bhkType?.trim();
      if (!type) continue;
      const current = result.get(type) ?? [];
      for (const [basis, rawValue] of [["carpet", flat.carpetArea], ["builtup", flat.builtupArea]] as const) {
        const value = Number(rawValue);
        if (!Number.isFinite(value) || value <= 0) continue;
        const key = `${type}:${basis}:${value}`;
        if (!current.some((option) => option.key === key)) current.push({ key, value, basis });
      }
      result.set(type, current);
    }
    for (const rule of rules) {
      const condition = rule.conditions ?? {};
      const configuredTypes = condition.flatType && condition.flatType !== "any"
        ? (Array.isArray(condition.flatType) ? condition.flatType : [condition.flatType])
        : [...result.keys(), ...configuredPropertyTypes];
      const basis = condition.areaBasis === "builtup" ? "builtup" : "carpet";
      for (const type of configuredTypes) {
        if (!type) continue;
        const current = result.get(type) ?? [];
        for (const value of [condition.areaMin, condition.areaMax]) {
          if (value == null || !Number.isFinite(Number(value)) || Number(value) <= 0) continue;
          const numericValue = Number(value);
          const key = `${type}:${basis}:${numericValue}`;
          if (!current.some((option) => option.key === key)) current.push({ key, value: numericValue, basis });
        }
        result.set(type, current);
      }
    }
    for (const options of result.values()) options.sort((a, b) => a.value - b.value || a.basis.localeCompare(b.basis));
    return result;
  }, [flats, rules, configuredPropertyTypes]);

  const findRule = (type: string, area: AreaOption, parking: "yes" | "no") => {
    const matches = rules
      .filter((rule) => rule.enabled !== false)
      .filter((rule) => {
        const condition = rule.conditions ?? {};
        if (condition.flatType && condition.flatType !== "any") {
          const types = Array.isArray(condition.flatType) ? condition.flatType : [condition.flatType];
          if (!types.some((value) => normalizeType(value) === normalizeType(type))) return false;
        }
        if (condition.areaBasis && condition.areaBasis !== area.basis) return false;
        if (condition.areaMin != null && area.value < condition.areaMin) return false;
        if (condition.areaMax != null && area.value > condition.areaMax) return false;
        if (condition.parkingAvailable !== undefined && condition.parkingAvailable !== null && condition.parkingAvailable !== "any") {
          if (condition.parkingAvailable !== (parking === "yes")) return false;
        }
        return true;
      })
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
    return matches[0] ?? null;
  };

  if (propertyTypes.length === 0) {
    return (
      <div className="rounded-xl border border-border/70 bg-card p-4 text-xs text-muted-foreground">
        Add at least one flat with a BHK/RK type and carpet or built-up area to see selectable maintenance sizes.
      </div>
    );
  }

  return (
    <section className="rounded-xl border border-border/70 bg-card p-4">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-foreground">Choose a property maintenance rate</h3>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Select a property type, then an area. Each area has a separate parking choice.
        </p>
      </div>
      <div className="space-y-2">
        {propertyTypes.map((type) => {
          const typeOpen = openType === type;
          const areas = areasByType.get(type) ?? [];
          return (
            <div key={type} className="overflow-hidden rounded-lg border border-border/70">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left text-xs font-semibold text-foreground hover:bg-muted/50"
                aria-expanded={typeOpen}
                onClick={() => {
                  setOpenType(typeOpen ? null : type);
                  setOpenSize(null);
                }}
              >
                <span>{type} Maintenance Rate</span>
                <span className="text-muted-foreground">{typeOpen ? "−" : "+"}</span>
              </button>
              {typeOpen ? (
                <div className="border-t border-border/60 bg-muted/20 p-2">
                  {areas.length === 0 ? (
                    <p className="px-2 py-2 text-[11px] text-muted-foreground">No area has been saved for this property type.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {areas.map((area) => {
                        const sizeOpen = openSize === area.key;
                        return (
                          <div key={area.key} className="rounded-lg border border-border/60 bg-card">
                            <button
                              type="button"
                              className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-xs font-medium text-foreground hover:bg-muted/40"
                              aria-expanded={sizeOpen}
                              onClick={() => setOpenSize(sizeOpen ? null : area.key)}
                            >
                              <span>{area.value.toLocaleString("en-IN")} sq. ft. <span className="text-[10px] text-muted-foreground">({area.basis === "carpet" ? "Carpet" : "Built-up"})</span></span>
                              <span className="text-muted-foreground">{sizeOpen ? "⌃" : "⌄"}</span>
                            </button>
                            {sizeOpen ? (
                              <div className="grid gap-2 border-t border-border/60 p-2 sm:grid-cols-2">
                                {(["yes", "no"] as const).map((parking) => {
                                  const rule = findRule(type, area, parking);
                                  const legacy = legacyRates.find((rate) => normalizeType(rate.bhkType) === normalizeType(type));
                                  const amount = rule ? estimateAmount(rule, area.value) : legacy ? legacy.amountPaise : null;
                                  const selection = { propertyType: type, area: area.value, areaBasis: area.basis, parking };
                                  return (
                                    <div
                                      key={parking}
                                      className="rounded-lg border border-border/70 bg-card p-2 transition hover:border-primary/60 hover:bg-primary/[0.04]"
                                    >
                                      <button type="button" className="w-full text-left" onClick={() => onSelect(selection)}>
                                      <span className="block text-xs font-medium text-foreground">
                                        {area.value.toLocaleString("en-IN")} sq. ft. – {parking === "yes" ? "With Parking" : "Without Parking"}
                                      </span>
                                      <span className={`mt-1 block text-[11px] ${rule || legacy ? "text-primary" : "text-muted-foreground"}`}>
                                        {amount == null
                                          ? "No matching rate yet"
                                          : rule?.amountMode === "per_sqft"
                                            ? `₹${((rule.perSqftRatePaise ?? 0) / 100).toLocaleString("en-IN")} / sq. ft. · ~₹${(amount / 100).toLocaleString("en-IN")}/month`
                                            : `₹${(amount / 100).toLocaleString("en-IN")}/month`}
                                      </span>
                                      </button>
                                      {(onEdit || (rule?._id && onDelete)) && (
                                        <div className="mt-2 flex items-center gap-3 border-t border-border/60 pt-2">
                                          {onEdit && (
                                            <button type="button" className="text-[10px] font-medium text-primary underline underline-offset-2" onClick={() => rule ? onEdit(rule, selection) : onSelect(selection)}>
                                              Edit rate
                                            </button>
                                          )}
                                          {onDelete && (
                                            <button type="button" className="text-[10px] font-medium text-destructive underline underline-offset-2" onClick={() => onDelete(rule, selection)}>
                                              Delete rate
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function normalizeType(value: string) {
  return value.toLowerCase().replace(/\s+/g, "").trim();
}

function estimateAmount(rule: MaintenanceRule, area: number) {
  const base = rule.amountMode === "per_sqft" ? area * (rule.perSqftRatePaise ?? 0) : (rule.baseAmountPaise ?? 0);
  return Math.max(0, Math.round(base + (rule.additionalChargePaise ?? 0)));
}
