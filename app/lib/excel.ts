import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

function decodeXml(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function attribute(source: string, name: string): string {
  const match = source.match(new RegExp(`${name}="([^"]*)"`));
  return match ? decodeXml(match[1]) : "";
}

function columnNumber(reference: string): number {
  const letters = reference.match(/[A-Z]+/i)?.[0]?.toUpperCase() ?? "A";
  return [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function cellText(xml: string): string {
  const inline = xml.match(/<t[^>]*>([\s\S]*?)<\/t>/i);
  if (inline) return decodeXml(inline[1]);
  const value = xml.match(/<v[^>]*>([\s\S]*?)<\/v>/i);
  return value ? decodeXml(value[1]) : "";
}

export function parseExcelRows(input: Uint8Array): Record<string, string>[] {
  const files = unzipSync(input);
  const expandedSize = Object.values(files).reduce((total, file) => total + file.byteLength, 0);
  if (expandedSize > 20_000_000) throw new Error("The workbook expands beyond the safe 20 MB limit.");
  const sheet = files["xl/worksheets/sheet1.xml"];
  if (!sheet) throw new Error("The workbook has no readable first sheet.");
  const shared = files["xl/sharedStrings.xml"] ? [...strFromU8(files["xl/sharedStrings.xml"]).matchAll(/<si>([\s\S]*?)<\/si>/gi)].map((match) => cellText(match[1])) : [];
  const matrix: string[][] = [];
  for (const rowMatch of strFromU8(sheet).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gi)) {
    const row: string[] = [];
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/gi)) {
      const attrs = cellMatch[1];
      const type = attribute(attrs, "t");
      const ref = attribute(attrs, "r");
      const raw = cellText(cellMatch[2]);
      row[columnNumber(ref)] = type === "s" && shared[Number(raw)] !== undefined ? shared[Number(raw)] : raw;
    }
    matrix.push(row);
  }
  const headers = (matrix.shift() ?? []).map((header) => header.trim());
  if (!headers.some(Boolean)) throw new Error("The first sheet must have a header row.");
  return matrix.filter((row) => row.some((value) => value?.trim())).map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ""])));
}

function xmlCell(reference: string, value: string | number): string {
  const escaped = String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return `<c r="${reference}" t="inlineStr"><is><t>${escaped}</t></is></c>`;
}

function worksheet(rows: Array<Array<string | number>>): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => xmlCell(`${String.fromCharCode(65 + columnIndex)}${rowIndex + 1}`, value)).join("")}</row>`).join("")}</sheetData></worksheet>`;
}

export function buildExcelTemplate(): Uint8Array {
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Flats" sheetId="1" r:id="rId1"/><sheet name="Instructions" sheetId="2" r:id="rId2"/></sheets></workbook>`;
  const relationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const flats = [["Building Name", "Wing Name", "Flat Number", "BHK Type", "Carpet Area", "Built-up Area", "Occupancy Status", "Parking Available", "Parking Slots", "Parking Type", "Floor", "Parking Number", "Owner Name", "Owner Phone", "Maintenance Enabled", "Maintenance Calculation Type", "Maintenance Area Basis", "Maintenance Amount", "Maintenance Parking Charge", "Maintenance Rental Surcharge", "Maintenance Effective From"], ["Tower A", "A", "101", "2 BHK", 950, 1100, "owner_occupied", "true", 1, "covered", "1", "P-101", "", "", "true", "fixed", "carpet", 2500, 200, 0, ""], ["Tower A", "A", "102", "2 BHK", 950, 1100, "rented", "false", 0, "", "1", "", "", "", "false", "fixed", "carpet", "", 0, 10, ""]];
  const instructions = [["HOMORA building and flat import"], ["Required columns", "Building Name, Wing Name, Flat Number"], ["Optional columns", "BHK Type, Carpet Area, Built-up Area, Occupancy Status, Parking Available, Parking Slots, Parking Type, Floor, Parking Number, Owner Name, Owner Phone"], ["Maintenance columns", "Maintenance Enabled, Maintenance Calculation Type, Maintenance Area Basis, Maintenance Amount, Maintenance Parking Charge, Maintenance Rental Surcharge, Maintenance Effective From"], ["Occupancy Status", "Use owner_occupied, rented, vacant or unknown."], ["Parking", "Parking Available is true/false/1/0. Parking Slots is a non-negative whole number."], ["Flat maintenance", "Set Maintenance Enabled to true and enter a fixed monthly amount or a per_sqft rate. Use carpet/builtup area basis. A per_sqft row requires the matching area."], ["Maintenance parking/rent", "Maintenance Parking Charge is per parking slot in rupees. Maintenance Rental Surcharge is a percentage applied only to rented flats."], ["Effective date", "Maintenance Effective From is optional and uses YYYY-MM-DD; blank means today."], ["Important", "Owner/tenant columns are informational only. Use resident approval for assignments."], ["Safety", "Existing buildings, wings, flats, assignments, bills, and payments are never overwritten."]];
  return zipSync({ "[Content_Types].xml": strToU8(contentTypes), "_rels/.rels": strToU8(rootRels), "xl/workbook.xml": strToU8(workbook), "xl/_rels/workbook.xml.rels": strToU8(relationships), "xl/worksheets/sheet1.xml": strToU8(worksheet(flats)), "xl/worksheets/sheet2.xml": strToU8(worksheet(instructions)) });
}
