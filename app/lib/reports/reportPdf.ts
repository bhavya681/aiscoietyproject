import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { ReportDocument } from "./reportService";

const MARGIN = 40;
const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;

function safe(text: unknown) {
  return String(text ?? "").replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();
}
function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  const words = safe(text).split(" ").filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${line} ${words[i]}`;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) line = next;
    else { lines.push(line); line = words[i]; }
  }
  lines.push(line);
  return lines;
}

export async function buildReportPdf(doc: ReportDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const colCount = Math.max(1, doc.columns.length);
  // simple width allocation: first column small if '#', last columns with right align slightly narrower
  const contentW = PAGE_W - MARGIN * 2;
  const weights = doc.columns.map((c) => (c.key === "sr" ? 0.5 : c.align === "right" ? 1.1 : 1.6));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => (w / weightSum) * contentW);

  let page = pdf.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;
  let pageNo = 1;

  const drawHeader = () => {
    page.drawText(safe(doc.societyName), { x: MARGIN, y, size: 16, font: bold, color: rgb(0.1, 0.16, 0.28) });
    y -= 18;
    if (doc.societyAddress) {
      const addr = wrap(doc.societyAddress, font, 9, contentW);
      for (const line of addr.slice(0, 2)) { page.drawText(line, { x: MARGIN, y, size: 9, font, color: rgb(0.35, 0.38, 0.42) }); y -= 12; }
    }
    page.drawText(safe(doc.title), { x: MARGIN, y, size: 13, font: bold, color: rgb(0.12, 0.12, 0.14) });
    y -= 16;
    const metaLeft = doc.periodLabel ? `Period: ${doc.periodLabel}` : `Generated: ${new Date(doc.generatedAt).toLocaleString("en-IN")}`;
    const metaRight = `Generated: ${new Date(doc.generatedAt).toLocaleString("en-IN")}`;
    page.drawText(safe(metaLeft), { x: MARGIN, y, size: 9, font, color: rgb(0.35, 0.38, 0.42) });
    const rightW = font.widthOfTextAtSize(safe(metaRight), 9);
    page.drawText(safe(metaRight), { x: PAGE_W - MARGIN - rightW, y, size: 9, font, color: rgb(0.35, 0.38, 0.42) });
    y -= 10;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 1, color: rgb(0.82, 0.85, 0.9) });
    y -= 16;
  };

  const drawFooter = (p: PDFPage, n: number) => {
    const text = `Page ${n}`;
    const w = font.widthOfTextAtSize(text, 9);
    p.drawText(text, { x: PAGE_W - MARGIN - w, y: 20, size: 9, font, color: rgb(0.45, 0.48, 0.52) });
    p.drawText("AI Society - system generated report", { x: MARGIN, y: 20, size: 8, font, color: rgb(0.55, 0.58, 0.62) });
  };

  const newPage = () => {
    drawFooter(page, pageNo);
    page = pdf.addPage([PAGE_W, PAGE_H]);
    pageNo += 1;
    y = PAGE_H - MARGIN;
    drawHeader();
    drawTableHeader();
  };

  const rowHeight = (lines: string[], base = 12) => Math.max(18, lines.length * base + 6);

  const drawTableHeader = () => {
    const headerH = 20;
    page.drawRectangle({ x: MARGIN, y: y - headerH + 4, width: contentW, height: headerH, color: rgb(0.93, 0.95, 0.98) });
    let x = MARGIN;
    for (let i = 0; i < colCount; i++) {
      const col = doc.columns[i];
      const label = safe(col.label);
      const tx = col.align === "right" ? x + widths[i] - 4 - bold.widthOfTextAtSize(label, 9) : x + 4;
      page.drawText(label, { x: tx, y: y - 10, size: 9, font: bold, color: rgb(0.18, 0.22, 0.3) });
      x += widths[i];
    }
    y -= headerH;
  };

  const drawRow = (row: Record<string, string | number>, index: number) => {
    const cellLines = doc.columns.map((c, i) => wrap(String(row[c.key] ?? ""), font, 8.5, Math.max(20, widths[i] - 8)));
    const maxLines = Math.max(...cellLines.map((l) => l.length), 1);
    const h = rowHeight(["x".repeat(1)], 10) + (maxLines - 1) * 10;
    if (y - h < 70) newPage();
    if (index % 2 === 1) {
      page.drawRectangle({ x: MARGIN, y: y - h + 4, width: contentW, height: h, color: rgb(0.985, 0.988, 0.995) });
    }
    let x = MARGIN;
    for (let i = 0; i < colCount; i++) {
      const col = doc.columns[i];
      const lines = cellLines[i];
      for (let li = 0; li < lines.length; li++) {
        const text = lines[li];
        const tx = col.align === "right" ? x + widths[i] - 4 - font.widthOfTextAtSize(text, 8.5) : x + 4;
        page.drawText(text, { x: tx, y: y - 12 - li * 10, size: 8.5, font, color: rgb(0.16, 0.18, 0.22) });
      }
      x += widths[i];
    }
    y -= h;
    page.drawLine({ start: { x: MARGIN, y: y + 4 }, end: { x: PAGE_W - MARGIN, y: y + 4 }, thickness: 0.5, color: rgb(0.9, 0.92, 0.94) });
  };

  drawHeader();
  drawTableHeader();

  if (doc.rows.length === 0) {
    const msg = doc.notes || "No data available for the selected criteria.";
    for (const line of wrap(msg, font, 10, contentW)) {
      if (y < 70) newPage();
      page.drawText(line, { x: MARGIN, y: y - 8, size: 10, font, color: rgb(0.35, 0.38, 0.42) });
      y -= 14;
    }
  } else {
    doc.rows.forEach((row, idx) => drawRow(row, idx));
  }

  if (doc.summary && doc.summary.length > 0) {
    if (y < 120) newPage();
    y -= 10;
    page.drawText("Summary", { x: MARGIN, y, size: 11, font: bold, color: rgb(0.12, 0.12, 0.14) });
    y -= 14;
    for (const item of doc.summary) {
      if (y < 60) newPage();
      page.drawText(safe(item.label), { x: MARGIN, y, size: 9.5, font, color: rgb(0.25, 0.28, 0.32) });
      const val = safe(item.value);
      page.drawText(val, { x: PAGE_W - MARGIN - font.widthOfTextAtSize(val, 9.5), y, size: 9.5, font: bold, color: rgb(0.12, 0.12, 0.14) });
      y -= 14;
    }
  }
  if (doc.notes && doc.rows.length > 0) {
    if (y < 80) newPage();
    y -= 8;
    page.drawText("Notes:", { x: MARGIN, y, size: 9, font: bold, color: rgb(0.3, 0.32, 0.36) }); y -= 12;
    for (const line of wrap(doc.notes, font, 9, contentW)) {
      if (y < 60) newPage();
      page.drawText(line, { x: MARGIN, y, size: 9, font, color: rgb(0.35, 0.38, 0.42) }); y -= 12;
    }
  }

  drawFooter(page, pageNo);
  return pdf.save();
}
