import { NextRequest, NextResponse } from "next/server";
import { buildReportDocument } from "@/app/lib/reports/reportService";
import { buildReportPdf } from "@/app/lib/reports/reportPdf";
import { isReportType, type ReportParams } from "@/app/lib/reports/reportRegistry";
import { getSocietyContext } from "@/app/lib/society";

function parseParams(input: any): ReportParams {
  const reportType = String(input?.reportType ?? "");
  if (!isReportType(reportType)) {
    throw Object.assign(new Error("Unsupported report type."), { status: 400 });
  }
  const params: ReportParams = { reportType };
  if (typeof input?.month === "string" && input.month) params.month = input.month;
  if (typeof input?.from === "string" && input.from) params.from = input.from;
  if (typeof input?.to === "string" && input.to) params.to = input.to;
  if (typeof input?.userId === "string" && input.userId) params.userId = input.userId;
  if (typeof input?.paymentId === "string" && input.paymentId) params.paymentId = input.paymentId;
  if (typeof input?.title === "string" && input.title) params.title = input.title;
  const limit = Number(input?.limit);
  if (Number.isFinite(limit) && limit > 0) params.limit = Math.min(1000, Math.floor(limit));
  return params;
}

async function build(req: NextRequest, paramsInput: any) {
  const societyResult = await getSocietyContext(req);
  if (!societyResult.ok) {
    throw Object.assign(new Error(societyResult.message), { status: societyResult.status });
  }
  const { context } = societyResult;
  const auth = { ...context.auth, societyId: context.societyId, societyRole: context.membershipRole };
  const params = parseParams(paramsInput);
  const doc = await buildReportDocument(auth as any, params);
  const bytes = await buildReportPdf(doc);
  return { doc, bytes };
}

function pdfResponse(doc: any, bytes: Uint8Array) {
  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${doc.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Report-Type": doc.reportType,
      "X-Report-Title": encodeURIComponent(doc.title),
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { doc, bytes } = await build(req, body);
    return pdfResponse(doc, bytes);
  } catch (error: any) {
    const status = Number(error?.status) || 500;
    return NextResponse.json({ error: error?.message || "Failed to generate report PDF" }, { status });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const { doc, bytes } = await build(req, Object.fromEntries(searchParams.entries()));
    return pdfResponse(doc, bytes);
  } catch (error: any) {
    const status = Number(error?.status) || 500;
    return NextResponse.json({ error: error?.message || "Failed to generate report PDF" }, { status });
  }
}
