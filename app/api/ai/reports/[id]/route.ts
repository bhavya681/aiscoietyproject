import { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext, canManageSociety } from "@/app/lib/society";
import { getAuthorizedGeneratedReport, toReportMeta } from "@/app/lib/reports/generatedReportService";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const societyResult = await getSocietyContext(req);
    if (!societyResult.ok) return apiError(societyResult.message, societyResult.status);
    const { context } = societyResult;
    const { id } = await params;
    const actingUser = { ...context.auth, societyId: context.societyId, societyRole: context.membershipRole };
    const result = await getAuthorizedGeneratedReport({
      id,
      user: actingUser,
      isAdmin: canManageSociety(context.membershipRole),
    });
    if (!result.ok) return apiError(result.message, result.status);
    return apiSuccess({ data: toReportMeta(result.record) }, "Report retrieved.", 200);
  } catch (error) {
    console.error("Get AI report error:", error);
    return apiError("Failed to retrieve report.", 500);
  }
}
