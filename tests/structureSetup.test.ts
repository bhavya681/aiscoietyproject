import test from "node:test";
import assert from "node:assert/strict";
import { buildQuickRows, normalizeRows } from "../app/lib/structureSetup.ts";
import { buildExcelTemplate, parseExcelRows } from "../app/lib/excel.ts";

test("quick setup generates floors and padded flat numbers", () => {
  const rows = buildQuickRows([{ name: "Tower A", wings: [{ name: "A", floors: 2, startFloor: 1, flatsPerFloor: 2, bhkType: "2 BHK" }] }]);
  assert.deepEqual(rows.map((row) => row.flatNumber), ["101", "102", "201", "202"]);
});

test("quick setup supports custom numbers and exclusions", () => {
  const rows = buildQuickRows([{ name: "Tower A", wings: [{ name: "A", floors: 3, startFloor: 0, flatsPerFloor: 2, excludedFloors: "1", excludedNumbers: "002,201", bhkType: "1 BHK" }] }]);
  assert.deepEqual(rows.map((row) => row.flatNumber), ["001", "202"]);
});

test("row normalization accepts Excel-style column names and clamps input", () => {
  const rows = normalizeRows([{ "Building Name": "Tower A", "Wing Name": "A", "Flat Number": 101, "BHK Type": "2 BHK", "Carpet Area": "950" }]);
  assert.equal(rows[0]?.buildingName, "Tower A");
  assert.equal(rows[0]?.flatNumber, "101");
  assert.equal(rows[0]?.carpetArea, 950);
});

test("generated Excel template can be parsed without spreadsheet library execution", () => {
  const rows = parseExcelRows(buildExcelTemplate());
  assert.equal(rows[0]?.["Building Name"], "Tower A");
  assert.equal(rows[1]?.["Flat Number"], "102");
});
