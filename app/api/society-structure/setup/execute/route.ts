import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import { executeSetup } from "@/app/lib/structureSetup";

export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request);
  if (!gate.ok) return gate.response;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const setupId = typeof body?.setupId === "string" ? body.setupId : "";
  if (!setupId || body?.confirm !== true) return apiError("Confirm the preview before creating the structure.", 400);
  try {
    const result = await executeSetup(setupId, gate.context.societyId, gate.context.auth.userId, Array.isArray(body?.rows) ? body.rows : undefined);
    return apiSuccess({ result }, "Building, wing, and flat setup completed.", 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not complete the setup.";
    if (message.includes("not found") || message.includes("already being") || message.includes("Fix all")) return apiError(message, 409);
    console.error("Structure setup execute error:", error);
    return apiError("Could not complete the setup. No existing records were overwritten.", 500);
  }
}
