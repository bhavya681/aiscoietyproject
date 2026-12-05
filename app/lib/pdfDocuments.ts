import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

type MoneyRow = { label: string; value: string; bold?: boolean };

function money(paise: number) {
  return `Rs ${(Number(paise || 0) / 100).toFixed(2)}`;
}

export async function buildInvoicePdf(input: {
  invoiceNumber: string;
  societyName: string;
  memberName: string;
  flatNumber: string;
  billingPeriod: string;
  issueDate: string;
  dueDate: string;
  status: string;
  rows: MoneyRow[];
  notes?: string;
}) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let y = 800;
  const draw = (text: string, x: number, size = 11, isBold = false, color = rgb(0.1,0.12,0.16)) => {
    page.drawText(String(text ?? ""), { x, y, size, font: isBold ? bold : font, color });
  };
  draw("INVOICE", 40, 22, true);
  y -= 18; draw(input.societyName, 40, 11, false, rgb(0.35,0.38,0.42));
  y -= 28; draw(`Invoice #: ${input.invoiceNumber}`, 40, 11, true); draw(`Status: ${input.status}`, 360, 11, true);
  y -= 16; draw(`Member: ${input.memberName}`, 40); draw(`Flat: ${input.flatNumber || "-"}`, 360);
  y -= 16; draw(`Billing period: ${input.billingPeriod}`, 40); draw(`Issue: ${input.issueDate}`, 360);
  y -= 16; draw(`Due: ${input.dueDate}`, 40);
  y -= 20; page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 1, color: rgb(0.85,0.87,0.9) });
  y -= 24; draw("Description", 40, 11, true); draw("Amount", 430, 11, true);
  y -= 10;
  for (const row of input.rows) {
    y -= 18;
    draw(row.label, 40, 11, !!row.bold);
    draw(row.value, 430, 11, !!row.bold);
  }
  y -= 20; page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 1, color: rgb(0.85,0.87,0.9) });
  if (input.notes) { y -= 24; draw("Notes:", 40, 10, true); y -= 14; draw(input.notes.slice(0, 180), 40, 10, false, rgb(0.35,0.38,0.42)); }
  y = 60; draw("This is a system-generated document from SocietyAI.", 40, 9, false, rgb(0.45,0.48,0.52));
  return pdf.save();
}

export async function buildReceiptPdf(input: {
  receiptNumber: string;
  societyName: string;
  memberName: string;
  flatNumber: string;
  paymentDate: string;
  method: string;
  reference: string;
  rows: MoneyRow[];
  notes?: string;
}) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let y = 800;
  const draw = (text: string, x: number, size = 11, isBold = false, color = rgb(0.1,0.12,0.16)) => {
    page.drawText(String(text ?? ""), { x, y, size, font: isBold ? bold : font, color });
  };
  draw("PAYMENT RECEIPT", 40, 22, true);
  y -= 18; draw(input.societyName, 40, 11, false, rgb(0.35,0.38,0.42));
  y -= 28; draw(`Receipt #: ${input.receiptNumber}`, 40, 11, true); draw(`Date: ${input.paymentDate}`, 360, 11, true);
  y -= 16; draw(`Member: ${input.memberName}`, 40); draw(`Flat: ${input.flatNumber || "-"}`, 360);
  y -= 16; draw(`Method: ${input.method}`, 40); draw(`Reference: ${input.reference || "-"}`, 360);
  y -= 20; page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 1, color: rgb(0.85,0.87,0.9) });
  y -= 24; draw("Description", 40, 11, true); draw("Amount", 430, 11, true); y -= 10;
  for (const row of input.rows) { y -= 18; draw(row.label, 40, 11, !!row.bold); draw(row.value, 430, 11, !!row.bold); }
  y -= 20; page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 1, color: rgb(0.85,0.87,0.9) });
  if (input.notes) { y -= 24; draw("Notes:", 40, 10, true); y -= 14; draw(input.notes.slice(0, 180), 40, 10, false, rgb(0.35,0.38,0.42)); }
  y = 60; draw("This is a system-generated document from SocietyAI.", 40, 9, false, rgb(0.45,0.48,0.52));
  return pdf.save();
}
