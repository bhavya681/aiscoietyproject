import { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext, canManageSociety } from "@/app/lib/society";
import { connectDB } from "@/app/lib/mongodb";
import GeneratedReport from "@/app/models/GeneratedReport";
import { toReportMeta } from "@/app/lib/reports/generatedReportService";

export async function GET(req: NextRequest) {
  try {
    const societyResult = await getSocietyContext(req);
    if (!societyResult.ok) return apiError(societyResult.message, societyResult.status);
    const { context } = societyResult;
    const isAdmin = canManageSociety(context.membershipRole);
    await connectDB();

    const filter: any = { societyId: context.societyId };
    if (!isAdmin) filter.createdBy = context.auth.userId;

    const limit = Math.min(100, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? 20)));
    const rows = await GeneratedReport.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    const data = rows.map((row) => toReportMeta(row));
    return apiSuccess({ data }, "Reports retrieved.", 200);
  } catch (error) {
    console.error("List AI reports error:", error);
    return apiError("Failed to retrieve reports.", 500);
  }
}
