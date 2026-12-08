import { NextRequest, NextResponse } from "next/server";
import { getSocietyContext, canManageSociety } from "@/app/lib/society";
import { getAuthorizedGeneratedReport } from "@/app/lib/reports/generatedReportService";
import { buildReportDocument } from "@/app/lib/reports/reportService";
import { buildReportPdf } from "@/app/lib/reports/reportPdf";
import { writeAuditLog } from "@/app/lib/audit";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const societyResult = await getSocietyContext(req);
    if (!societyResult.ok) {
      return NextResponse.json({ success: false, message: societyResult.message }, { status: societyResult.status });
    }
    const { context } = societyResult;
    const { id } = await params;
    const actingUser = { ...context.auth, societyId: context.societyId, societyRole: context.membershipRole };
    const result = await getAuthorizedGeneratedReport({
      id,
      user: actingUser,
      isAdmin: canManageSociety(context.membershipRole),
    });
    if (!result.ok) {
      return NextResponse.json({ success: false, message: result.message }, { status: result.status });
    }
    const record = result.record as any;
    const doc = await buildReportDocument(actingUser, record.params || { reportType: record.reportType });
    const bytes = await buildReportPdf(doc);
    const filename = String(record.filename || doc.filename || "report.pdf");

    await writeAuditLog({
      societyId: String(context.societyId),
      actorId: String(context.auth.userId),
      action: "ai_report.downloaded",
      entityType: "GeneratedReport",
      entityId: String(record._id),
      after: { filename, reportType: record.reportType },
    }).catch(() => undefined);

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Report-Type": String(record.reportType || doc.reportType),
        "X-Report-Title": encodeURIComponent(String(record.title || doc.title)),
      },
    });
  } catch (error: any) {
    console.error("Download AI report error:", error);
    const status = Number(error?.status) || 500;
    return NextResponse.json({ success: false, message: error?.message || "Failed to download report." }, { status });
  }
}
