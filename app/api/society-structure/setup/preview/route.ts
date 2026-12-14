import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireSocietyAdmin } from "@/app/lib/society";
import StructureSetupOperation from "@/app/models/StructureSetupOperation";
import { buildQuickRows, MAX_SETUP_ROWS, normalizeRows, previewRows } from "@/app/lib/structureSetup";
import { parseExcelRows } from "@/app/lib/excel";

function modeOf(value: unknown): "all_or_nothing" | "valid_only" {
  return value === "valid_only" ? "valid_only" : "all_or_nothing";
}

export async function POST(request: NextRequest) {
  const gate = await requireSocietyAdmin(request);
  if (!gate.ok) return gate.response;
  const contentType = request.headers.get("content-type") ?? "";
  let source: "quick_setup" | "excel_import" = "quick_setup";
  let mode: "all_or_nothing" | "valid_only" = "all_or_nothing";
  let idempotencyKey = request.headers.get("idempotency-key")?.trim() || `structure-preview:${gate.context.auth.userId}:${Date.now()}`;
  let input: unknown;
  try {
    if (contentType.includes("multipart/form-data")) {
      source = "excel_import";
      const form = await request.formData();
      mode = modeOf(form.get("mode"));
      idempotencyKey = String(form.get("idempotencyKey") || idempotencyKey).slice(0, 180);
      const file = form.get("file");
      if (!(file instanceof File)) return apiError("Choose an Excel file first.", 400);
      if (!file.name.toLocaleLowerCase().endsWith(".xlsx")) return apiError("Please upload an .xlsx workbook. Legacy .xls files are not supported.", 415);
      if (file.size > 1_000_000) return apiError("Excel file must be 1 MB or smaller.", 413);
      input = parseExcelRows(new Uint8Array(await file.arrayBuffer()));
    } else {
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      if (!body) return apiError("A setup payload is required.", 400);
      mode = modeOf(body.mode);
      idempotencyKey = String(body.idempotencyKey || idempotencyKey).slice(0, 180);
      input = Array.isArray(body.rows) ? body.rows : buildQuickRows(body.buildings);
    }
    const rows = normalizeRows(input);
    if (!rows.length) return apiError("No building, wing, and flat rows were found.", 400);
    if (rows.length > MAX_SETUP_ROWS) return apiError(`A setup can contain at most ${MAX_SETUP_ROWS} flats.`, 413);
    const preview = await previewRows(gate.context.societyId, rows);
    const operation = await StructureSetupOperation.create({ societyId: gate.context.societyId, requestedBy: gate.context.auth.userId, source, mode, idempotencyKey, rows: preview.rows, validationErrors: preview.rows.flatMap((row) => row.errors.length ? [{ rowNumber: row.rowNumber, errors: row.errors }] : []), summary: preview.summary });
    return apiSuccess({ setupId: String(operation._id), source, mode, rows: preview.rows, summary: preview.summary }, "Setup preview ready. No records have been created.", 200);
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return apiError("This preview request was already submitted. Use a new idempotency key.", 409);
    console.error("Structure setup preview error:", error);
    return apiError("Could not prepare the setup preview.", 500);
  }
}
