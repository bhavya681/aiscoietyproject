import type { NextRequest } from "next/server";
import { requireSocietyAdmin } from "@/app/lib/society";
import { buildExcelTemplate } from "@/app/lib/excel";

export async function GET(request: NextRequest) {
  const gate = await requireSocietyAdmin(request);
  if (!gate.ok) return gate.response;
  return new Response(buildExcelTemplate() as BodyInit, { status: 200, headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=homora-building-flat-template.xlsx", "Cache-Control": "no-store" } });
}
