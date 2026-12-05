import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireCronSecret } from "@/app/lib/cronAuth";
import { jobInterest } from "@/app/lib/cronJobs";

export async function GET(request: NextRequest) {
  const gate = requireCronSecret(request);
  if (!gate.ok) return gate.response;
  try { return apiSuccess((await jobInterest()) as any, "Interest job completed.", 200); }
  catch (e) { console.error("Cron interest error:", e); return apiError("Internal server error.", 500); }
}
