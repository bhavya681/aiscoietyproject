import { tool } from "@langchain/core/tools";
import { z } from "zod";

import { getToolUser } from "../toolContext";
import { buildReportDocument } from "@/app/lib/reports/reportService";
import { isReportType, REPORT_LABELS, REPORT_TYPES } from "@/app/lib/reports/reportRegistry";

const schema = z.object({
  reportType: z.enum(REPORT_TYPES).describe("Type of report to generate."),
  month: z.string().optional().describe("Billing month in YYYY-MM format, e.g. 2026-05."),
  from: z.string().optional().describe("Optional start date (YYYY-MM-DD) when month is not provided."),
  to: z.string().optional().describe("Optional end date (YYYY-MM-DD) when month is not provided."),
  userId: z.string().optional().describe("Optional member userId filter for admin payment history reports."),
  paymentId: z.string().optional().describe("Required for payment_receipt report."),
  title: z.string().optional().describe("Optional custom report title."),
  limit: z.number().int().positive().max(1000).optional().describe("Max rows to include."),
});

export const generateReportPdfTool = tool(
  async (input, config) => {
    const user = getToolUser(config);
    if (!user) {
      return { success: false as const, error: "UNAUTHORIZED", message: "No authenticated user was supplied to this tool." };
    }
    if (!isReportType(input.reportType)) {
      return { success: false as const, error: "INVALID_TYPE", message: "Unsupported report type." };
    }

    try {
      const doc = await buildReportDocument(user, input);
      const query = new URLSearchParams();
      query.set("reportType", doc.reportType);
      if (input.month) query.set("month", input.month);
      if (input.from) query.set("from", input.from);
      if (input.to) query.set("to", input.to);
      if (input.userId) query.set("userId", input.userId);
      if (input.paymentId) query.set("paymentId", input.paymentId);
      if (input.title) query.set("title", input.title);
      if (input.limit) query.set("limit", String(input.limit));

      return {
        success: true as const,
        message: `${doc.title} is ready. You can download or share the PDF.`,
        report: {
          reportType: doc.reportType,
          title: doc.title,
          filename: doc.filename,
          downloadPath: `/reports/pdf?${query.toString()}`,
          generatedAt: doc.generatedAt,
          periodLabel: doc.periodLabel,
          societyName: doc.societyName,
          rowCount: doc.rows.length,
          summary: doc.summary ?? [],
          notes: doc.notes ?? null,
          columns: doc.columns,
          rowsPreview: doc.rows.slice(0, 8),
          availableReportTypes: REPORT_TYPES.map((t) => ({ value: t, label: REPORT_LABELS[t] })),
        },
      };
    } catch (error: any) {
      return {
        success: false as const,
        error: "REPORT_FAILED",
        message: error?.message || "Failed to generate report.",
      };
    }
  },
  {
    name: "generate_report_pdf",
    description:
      "Generate a real society report PDF from system data and return a downloadable report link. Use for requests like 'generate pending maintenance report PDF', 'resident list report', 'payment history PDF for this month', 'flat-wise maintenance statement', 'monthly financial summary'. Only use supported report types and real data; for unsupported requests (like complaints/notices when no data exists) return the tool's message.",
    schema,
  }
);
