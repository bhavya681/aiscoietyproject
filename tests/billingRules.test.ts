import test from "node:test";
import assert from "node:assert/strict";

import {
  billingPeriodFromDate,
  financialYearForPeriod,
  isValidBillingPeriod,
  parseBillingPeriod,
} from "../app/lib/billingRules.ts";

test("billing period parsing accepts only YYYY-MM", () => {
  assert.deepEqual(parseBillingPeriod("2026-11"), {
    year: 2026,
    month: 11,
  });
  assert.equal(isValidBillingPeriod("2026-13"), false);
  assert.equal(isValidBillingPeriod("2026-1"), false);
});

test("billingPeriodFromDate uses UTC month", () => {
  assert.equal(
    billingPeriodFromDate(new Date("2026-11-30T18:30:00.000Z")),
    "2026-11"
  );
});

test("financial year runs from April to March", () => {
  assert.equal(financialYearForPeriod("2026-04"), "2026-2027");
  assert.equal(financialYearForPeriod("2026-03"), "2025-2026");
});

test("financialYearForPeriod rejects invalid periods", () => {
  assert.throws(() => financialYearForPeriod("bad-period"));
});
