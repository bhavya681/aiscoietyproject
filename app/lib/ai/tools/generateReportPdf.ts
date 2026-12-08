import { tool } from "@langchain/core/tools";
import { z } from "zod";

import { getToolUser } from "../toolContext";
import { isReportType, REPORT_LABELS, REPORT_TYPES } from "@/app/lib/reports/reportRegistry";
import { createGeneratedReport, toReportMeta } from "@/app/lib/reports/generatedReportService";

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
      const { record, doc } = await createGeneratedReport(user, input);
      const meta = toReportMeta(record, doc);

      return {
        success: true as const,
        message: `${meta.title} is ready. You can preview, download, or share the PDF.`,
        report: {
          id: meta.id,
          reportType: meta.reportType,
          title: meta.title,
          filename: meta.fileName,
          downloadPath: meta.downloadEndpoint,
          generatedAt: meta.generatedAt,
          periodLabel: meta.periodLabel,
          societyName: meta.societyName,
          rowCount: meta.rowCount,
          summary: meta.summary ?? [],
          notes: meta.notes ?? null,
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
      "Generate a real society report PDF from system data and return a secure downloadable report. Use for requests like 'generate pending maintenance report PDF', 'resident list report', 'payment history PDF for this month', 'flat-wise maintenance statement', 'monthly financial summary'. Only use supported report types and real data; for unsupported requests (like complaints/notices when no data exists) return the tool's message.",
    schema,
  }
);
