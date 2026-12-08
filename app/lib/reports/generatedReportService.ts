import { randomUUID } from "node:crypto";
import type { AuthUser } from "@/app/lib/auth";
import { connectDB } from "@/app/lib/mongodb";
import GeneratedReport from "@/app/models/GeneratedReport";
import { writeAuditLog } from "@/app/lib/audit";
import { buildReportDocument, type ReportDocument } from "./reportService";
import type { ReportParams } from "./reportRegistry";
import { buildReportPdf } from "./reportPdf";

export type GeneratedReportMeta = {
  id: string;
  fileName: string;
  reportType: string;
  title: string;
  mimeType: string;
  generatedAt: string;
  downloadEndpoint: string;
  periodLabel?: string;
  societyName: string;
  rowCount: number;
  summary?: { label: string; value: string }[];
  notes?: string | null;
};

function downloadEndpoint(id: string) {
  return `/api/ai/reports/${id}/download`;
}

export function toReportMeta(
  record: any,
  doc?: Pick<ReportDocument, "societyName" | "summary" | "notes" | "periodLabel" | "reportType" | "title" | "filename" | "rows">
): GeneratedReportMeta {
  return {
    id: String(record._id),
    fileName: String(record.filename ?? doc?.filename ?? "report.pdf"),
    reportType: String(record.reportType ?? doc?.reportType),
    title: String(record.title ?? doc?.title ?? "Report"),
    mimeType: String(record.mimeType ?? "application/pdf"),
    generatedAt: new Date(record.createdAt ?? Date.now()).toISOString(),
    downloadEndpoint: downloadEndpoint(String(record._id)),
    periodLabel: record.periodLabel || doc?.periodLabel || undefined,
    societyName: String(doc?.societyName ?? ""),
    rowCount: Number(record.rowCount ?? doc?.rows?.length ?? 0),
    summary: Array.isArray(record.summary) ? record.summary : (doc?.summary ?? []),
    notes: record.notes ?? doc?.notes ?? null,
  };
}

export async function createGeneratedReport(user: AuthUser, params: ReportParams) {
  const doc = await buildReportDocument(user, params);
  const bytes = await buildReportPdf(doc);
  await connectDB();

  const created = await GeneratedReport.create({
    societyId: user.societyId,
    createdBy: user.userId,
    reportType: doc.reportType,
    title: doc.title,
    filename: doc.filename,
    mimeType: "application/pdf",
    params,
    periodLabel: doc.periodLabel ?? "",
    rowCount: doc.rows.length,
    summary: doc.summary ?? [],
    notes: doc.notes ?? "",
    status: "generated",
  });

  await writeAuditLog({
    societyId: String(user.societyId),
    actorId: String(user.userId),
    action: "ai_report.generated",
    entityType: "GeneratedReport",
    entityId: String(created._id),
    after: {
      reportType: doc.reportType,
      title: doc.title,
      filename: doc.filename,
      rowCount: doc.rows.length,
      periodLabel: doc.periodLabel ?? null,
    },
    requestId: randomUUID(),
  }).catch((err) => {
    // Logging must not block report delivery.
    console.error("Failed to audit report generation:", err);
  });

  return { record: created, doc, bytes };
}

export async function getAuthorizedGeneratedReport(input: {
  id: string;
  user: AuthUser;
  isAdmin: boolean;
}) {
  await connectDB();
  const record = await GeneratedReport.findById(input.id).lean();
  if (!record) return { ok: false as const, status: 404, message: "Report not found." };
  if (String((record as any).societyId) !== String(input.user.societyId)) {
    return { ok: false as const, status: 404, message: "Report not found." };
  }
  if (!input.isAdmin && String((record as any).createdBy) !== String(input.user.userId)) {
    return { ok: false as const, status: 403, message: "You do not have access to this report." };
  }
  return { ok: true as const, record };
}
