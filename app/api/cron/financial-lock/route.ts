import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireCronSecret } from "@/app/lib/cronAuth";
import { jobFinancialLock } from "@/app/lib/cronJobs";

export async function GET(request: NextRequest) {
  const gate = requireCronSecret(request);
  if (!gate.ok) return gate.response;
  try {
    const result = await jobFinancialLock();
    return apiSuccess(result as any, "Financial period lock job completed.", 200);
  } catch (error) {
    console.error("Cron financial-lock error:", error);
    return apiError("Internal server error.", 500);
  }
}
