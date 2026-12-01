import test from "node:test";
import assert from "node:assert/strict";

import {
  formatINRFromPaise,
  paiseToRupees,
  rupeesToPaise,
  sumPaise,
} from "../app/lib/money.ts";

test("rupeesToPaise converts decimal strings exactly", () => {
  assert.equal(rupeesToPaise("4000"), 400000);
  assert.equal(rupeesToPaise("4000.5"), 400050);
  assert.equal(rupeesToPaise("4000.05"), 400005);
});

test("rupeesToPaise converts safe numbers with two decimals", () => {
  assert.equal(rupeesToPaise(4000.05), 400005);
});

test("rupeesToPaise rejects invalid values", () => {
  assert.throws(() => rupeesToPaise("-1"));
  assert.throws(() => rupeesToPaise("10.999"));
  assert.throws(() => rupeesToPaise("1.005"));
  assert.throws(() => rupeesToPaise(1.005));
  assert.throws(() => rupeesToPaise(Number.NaN));
});

test("paiseToRupees and sumPaise stay integer-backed", () => {
  assert.equal(paiseToRupees(400005), 4000.05);
  assert.equal(sumPaise([100, 250, 400]), 750);
  assert.throws(() =>
    sumPaise([Number.MAX_SAFE_INTEGER, 1])
  );
});

test("formatINRFromPaise formats Indian currency", () => {
  const formatted = formatINRFromPaise(400005);

  assert.match(formatted, /4,000\.05/);
});
