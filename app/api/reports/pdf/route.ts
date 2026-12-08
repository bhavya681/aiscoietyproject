import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/app/lib/auth";
import { buildReportDocument } from "@/app/lib/reports/reportService";
import { buildReportPdf } from "@/app/lib/reports/reportPdf";
import { isReportType, type ReportParams } from "@/app/lib/reports/reportRegistry";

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

async function handle(paramsInput: any) {
  const params = parseParams(paramsInput);
  // route-level auth is resolved inside build via passed user; but we need user here
  return params;
}

export async function POST(req: NextRequest) {
  try {
    const auth = getAuthenticatedUser(req);
    if (!auth?.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const params = await handle(body);
    const doc = await buildReportDocument(auth as any, params);
    const bytes = await buildReportPdf(doc);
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
  } catch (error: any) {
    const status = Number(error?.status) || 500;
    return NextResponse.json({ error: error?.message || "Failed to generate report PDF" }, { status });
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = getAuthenticatedUser(req);
    if (!auth?.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { searchParams } = new URL(req.url);
    const params = await handle(Object.fromEntries(searchParams.entries()));
    const doc = await buildReportDocument(auth as any, params);
    const bytes = await buildReportPdf(doc);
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
  } catch (error: any) {
    const status = Number(error?.status) || 500;
    return NextResponse.json({ error: error?.message || "Failed to generate report PDF" }, { status });
  }
}
