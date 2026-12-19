import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { resolvePricingAccess } from "@/app/lib/maintenancePricingAccess";
import { createPricingPlan } from "@/app/lib/maintenancePricingService";
import { pricingPlanCreateSchema } from "@/app/lib/maintenancePricingValidation";
import MaintenancePricingPlan from "@/app/models/MaintenancePricingPlan";
import MaintenancePricingPlanVersion from "@/app/models/MaintenancePricingPlanVersion";

export async function GET(request: NextRequest) {
  try {
    const gate = await resolvePricingAccess(request);
    if (!gate.ok) return gate.response;

    const plans = await MaintenancePricingPlan.find({ societyId: gate.access.societyId })
      .sort({ updatedAt: -1 })
      .lean();
    const versions = await MaintenancePricingPlanVersion.find({
      planId: { $in: plans.map((plan) => plan._id) },
    })
      .sort({ version: -1 })
      .lean();

    const versionsByPlan = new Map<string, any[]>();
    for (const version of versions) {
      const key = String(version.planId);
      const list = versionsByPlan.get(key) ?? [];
      list.push(version);
      versionsByPlan.set(key, list);
    }

    const summary = plans.map((plan) => {
      const planVersions = versionsByPlan.get(String(plan._id)) ?? [];
      const active =
        planVersions.find(
          (version) => plan.activeVersionId && String(version._id) === String(plan.activeVersionId)
        ) ??
        planVersions.find((version) => version.status === "active") ??
        null;
      const draft =
        planVersions.find((version) => version.status === "draft") ?? null;
      const published =
        planVersions.find(
          (version) => version.status === "active" || version.status === "superseded"
        ) ?? null;
      const source = active ?? draft ?? published;

      return {
        _id: String(plan._id),
        societyId: String(plan.societyId),
        name: plan.name,
        description: plan.description ?? "",
        status: plan.status,
        activeVersionId: plan.activeVersionId ? String(plan.activeVersionId) : null,
        currentVersionNumber: plan.currentVersionNumber ?? 1,
        effectiveFrom: new Date(plan.effectiveFrom).toISOString(),
        effectiveTo: plan.effectiveTo ? new Date(plan.effectiveTo).toISOString() : null,
        activatedAt: plan.activatedAt ? new Date(plan.activatedAt).toISOString() : null,
        deactivatedAt: plan.deactivatedAt ? new Date(plan.deactivatedAt).toISOString() : null,
        createdAt: plan.createdAt ? new Date(plan.createdAt).toISOString() : null,
        updatedAt: plan.updatedAt ? new Date(plan.updatedAt).toISOString() : null,
        currentVersion: source
          ? {
              _id: String(source._id),
              version: source.version,
              status: source.status,
              name: source.name,
              effectiveFrom: new Date(source.effectiveFrom).toISOString(),
              effectiveTo: source.effectiveTo
                ? new Date(source.effectiveTo).toISOString()
                : null,
              ruleCount: source.rules?.length ?? 0,
              parkingBandCount: source.parkingCharges?.length ?? 0,
            }
          : null,
        draftVersion: draft
          ? {
              _id: String(draft._id),
              version: draft.version,
              status: draft.status,
              ruleCount: draft.rules?.length ?? 0,
            }
          : null,
      };
    });

    return apiSuccess({ plans: summary }, "Pricing plans fetched.", 200);
  } catch (error) {
    console.error("List pricing plans error:", error);
    return apiError("Internal server error.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await resolvePricingAccess(request, { mutation: true });
    if (!gate.ok) return gate.response;

    const body = await request.json().catch(() => null);
    const parsed = pricingPlanCreateSchema.safeParse(body);

    if (!parsed.success) {
      return apiError(parsed.error.issues[0]?.message ?? "Invalid pricing plan.", 400);
    }

    const detail = await createPricingPlan(
      {
        name: parsed.data.name,
        description: parsed.data.description,
        effectiveFrom: parsed.data.effectiveFrom,
        effectiveTo: parsed.data.effectiveTo,
        version: parsed.data.version,
      },
      gate.access
    );

    return apiSuccess({ plan: detail }, "Pricing plan created.", 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    if (message.includes("invalid") || message.includes("required") || message.includes("overlap")) {
      return apiError(message, 400);
    }
    console.error("Create pricing plan error:", error);
    return apiError(message, 400);
  }
}