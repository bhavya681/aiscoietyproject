import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { getSocietyContext } from "@/app/lib/society";
import { isReportType, REPORT_TYPES, type ReportParams } from "@/app/lib/reports/reportRegistry";
import { createGeneratedReport, toReportMeta } from "@/app/lib/reports/generatedReportService";

const bodySchema = z.object({
  prompt: z.string().trim().max(2000).optional(),
  format: z.enum(["pdf"]).optional(),
  reportType: z.enum(REPORT_TYPES).optional(),
  month: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  userId: z.string().optional(),
  paymentId: z.string().optional(),
  title: z.string().optional(),
  limit: z.number().int().positive().max(1000).optional(),
});

function inferReportType(prompt: string): ReportParams["reportType"] | null {
  const p = prompt.toLowerCase();
  if (/(receipt)/.test(p)) return "payment_receipt";
  if (/(resident list|members list|all residents|flat owners)/.test(p)) return "resident_list";
  if (/(flat[- ]?wise|flat wise|flat statement)/.test(p)) return "flat_wise_statement";
  if (/(payment history|payments history|past payments)/.test(p)) return "payment_history";
  if (/(outstanding|dues|defaulters|pending dues)/.test(p)) return "outstanding_dues";
  if (/(pending maintenance|unpaid maintenance|maintenance pending|maintenance bills)/.test(p)) return "pending_maintenance";
  if (/(monthly income|income.?expense|income and expense)/.test(p)) return "monthly_income_expense";
  if (/(financial summary|finance summary|financial report)/.test(p)) return "financial_summary";
  if (/(complaint)/.test(p)) return "complaint_list";
  if (/(notice|announcement)/.test(p)) return "notice_list";
  return null;
}

function inferMonth(prompt: string): string | undefined {
  const m = prompt.match(/\b(20\d{2})-(0[1-9]|1[0-2])\b/);
  if (m) return `${m[1]}-${m[2]}`;
  const named = prompt.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d{2})\b/i);
  if (!named) return undefined;
  const idx = ["january","february","march","april","may","june","july","august","september","october","november","december"].indexOf(named[1].toLowerCase());
  if (idx < 0) return undefined;
  return `${named[2]}-${String(idx + 1).padStart(2, "0")}`;
}

function buildParams(body: z.infer<typeof bodySchema>): ReportParams {
  const prompt = body.prompt ?? "";
  const reportType = body.reportType ?? inferReportType(prompt);
  if (!reportType || !isReportType(reportType)) {
    throw Object.assign(new Error("Could not determine a supported report type. Please specify the report you need."), { status: 400 });
  }
  const params: ReportParams = { reportType };
  const month = body.month ?? inferMonth(prompt);
  if (month) params.month = month;
  if (body.from) params.from = body.from;
  if (body.to) params.to = body.to;
  if (body.userId) params.userId = body.userId;
  if (body.paymentId) params.paymentId = body.paymentId;
  if (body.title) params.title = body.title;
  if (typeof body.limit === "number") params.limit = body.limit;
  return params;
}

export async function POST(req: NextRequest) {
  try {
    const societyResult = await getSocietyContext(req);
    if (!societyResult.ok) return apiError(societyResult.message, societyResult.status);
    const { context } = societyResult;
    const actingUser = {
      ...context.auth,
      societyId: context.societyId,
      societyRole: context.membershipRole,
    };

    const json = await req.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) return apiError("Invalid request body.", 400);
    if (parsed.data.format && parsed.data.format !== "pdf") {
      return apiError("Only PDF format is supported.", 400);
    }

    const params = buildParams(parsed.data);
    const { record, doc } = await createGeneratedReport(actingUser, params);
    const meta = toReportMeta(record, doc);

    return apiSuccess({ data: meta }, "Report generated.", 200);
  } catch (error: any) {
    const status = Number(error?.status) || 500;
    console.error("AI report generate error:", error);
    return apiError(error?.message || "Failed to generate report.", status === 500 ? 500 : status);
  }
}
