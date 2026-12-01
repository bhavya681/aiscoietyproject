import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateSimpleInterest,
  dayCountBetween,
  dayFromIso,
  parseBasisPoints,
  roundInterestPaise,
  type InterestConfigSnapshot,
  type PrincipalReduction,
} from "../app/lib/interestMath.ts";

const ONE_YEAR_CONFIG: InterestConfigSnapshot = {
  version: 1,
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  annualRateBasisPoints: 1200,
  gracePeriodDays: 0,
  dayCountConvention: "THIRTY_360",
  roundingPolicy: "HALF_UP",
};

function calculate(options: {
  principalPaise: number;
  dueDate: string;
  asOfDate: string;
  configs?: InterestConfigSnapshot[];
  reductions?: PrincipalReduction[];
}) {
  return calculateSimpleInterest({
    principalPaise: options.principalPaise,
    dueDate: options.dueDate,
    asOfDate: options.asOfDate,
    configs: options.configs ?? [ONE_YEAR_CONFIG],
    reductions: options.reductions ?? [],
  });
}

test("₹10,000 at 12% for six months is ₹600 under 30/360", () => {
  const result = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2026-07-01",
  });

  assert.equal(result.segments[0].days, 180);
  assert.equal(result.interestPaise, 60_000);
  assert.equal(result.closingPrincipalPaise, 1_000_000);
});

test("a ₹4,000 principal payment reduces the principal used for future interest", () => {
  const result = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2026-07-01",
    reductions: [
      {
        allocationId: "allocation-1",
        effectiveDate: "2026-04-01",
        principalPaise: 400_000,
      },
    ],
  });

  assert.equal(result.segments.length, 2);
  assert.equal(result.segments[0].openingPrincipalPaise, 1_000_000);
  assert.equal(result.segments[1].openingPrincipalPaise, 600_000);
  assert.equal(result.segments[0].interestPaise, 30_000);
  assert.equal(result.segments[1].interestPaise, 18_000);
  assert.equal(result.interestPaise, 48_000);
  assert.equal(result.totalPrincipalReductionPaise, 400_000);
});

test("interest is never charged on previously charged interest", () => {
  const oneYear = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2027-01-01",
  });
  const twoYears = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2028-01-01",
  });

  assert.equal(oneYear.interestPaise, 120_000);
  assert.equal(twoYears.interestPaise, 240_000);
  assert.equal(twoYears.segments.every((segment) => segment.openingPrincipalPaise === 1_000_000), true);
});

test("no interest accrues during the grace period", () => {
  const config: InterestConfigSnapshot = {
    ...ONE_YEAR_CONFIG,
    dayCountConvention: "ACTUAL_365",
    gracePeriodDays: 30,
  };

  const withinGrace = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2026-01-31",
    configs: [config],
  });
  const afterGrace = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2026-02-01",
    configs: [config],
  });

  assert.equal(withinGrace.interestPaise, 0);
  assert.equal(withinGrace.chargedDays, 0);
  assert.equal(afterGrace.chargedDays, 1);
  assert.equal(afterGrace.segments[0].periodStart, "2026-01-31");
});

test("historical configuration versions are applied to their own periods", () => {
  const configs: InterestConfigSnapshot[] = [
    {
      ...ONE_YEAR_CONFIG,
      effectiveTo: "2026-04-01",
    },
    {
      ...ONE_YEAR_CONFIG,
      version: 2,
      effectiveFrom: "2026-04-01",
      annualRateBasisPoints: 1000,
    },
  ];

  const result = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2026-07-01",
    configs,
  });

  assert.deepEqual(result.configVersions, [1, 2]);
  assert.deepEqual(
    result.segments.map((segment) => segment.annualRateBasisPoints),
    [1200, 1000]
  );
  assert.equal(result.interestPaise, 55_000);
});

test("leap years use the configured day-count convention", () => {
  const actual = calculate({
    principalPaise: 1_000_000,
    dueDate: "2024-01-01",
    asOfDate: "2024-07-01",
    configs: [
      {
        ...ONE_YEAR_CONFIG,
        effectiveFrom: "2024-01-01",
        dayCountConvention: "ACTUAL_365",
      },
    ],
  });
  const thirty360 = calculate({
    principalPaise: 1_000_000,
    dueDate: "2024-01-01",
    asOfDate: "2024-07-01",
    configs: [{ ...ONE_YEAR_CONFIG, effectiveFrom: "2024-01-01" }],
  });

  assert.equal(actual.chargedDays, 182);
  assert.equal(actual.interestPaise, 59_836);
  assert.equal(thirty360.chargedDays, 180);
  assert.equal(thirty360.interestPaise, 60_000);
});

test("month boundaries follow 30/360 NASD adjustments", () => {
  assert.equal(dayCountBetween(dayFromIso("2026-01-31"), dayFromIso("2026-02-28"), "THIRTY_360"), 28);
  assert.equal(dayCountBetween(dayFromIso("2026-01-31"), dayFromIso("2026-03-31"), "THIRTY_360"), 60);
  assert.equal(dayCountBetween(dayFromIso("2024-01-31"), dayFromIso("2024-03-31"), "THIRTY_360"), 60);

  const result = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-31",
    asOfDate: "2026-03-31",
  });

  assert.equal(result.chargedDays, 60);
  assert.equal(result.interestPaise, 20_000);
});

test("zero outstanding principal produces zero interest", () => {
  const result = calculate({
    principalPaise: 0,
    dueDate: "2026-01-01",
    asOfDate: "2026-07-01",
  });

  assert.equal(result.interestPaise, 0);
  assert.equal(
    result.segments.every((segment) => segment.interestPaise === 0),
    true
  );
});

test("fully paid principal before accrual produces zero interest", () => {
  const result = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2026-07-01",
    reductions: [
      {
        allocationId: "allocation-paid",
        effectiveDate: "2026-01-01",
        principalPaise: 1_000_000,
      },
    ],
  });

  assert.equal(result.interestPaise, 0);
  assert.equal(result.closingPrincipalPaise, 0);
});

test("duplicate reduction ids are counted once", () => {
  const result = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2026-07-01",
    reductions: [
      {
        allocationId: "allocation-duplicate",
        effectiveDate: "2026-04-01",
        principalPaise: 400_000,
      },
      {
        allocationId: "allocation-duplicate",
        effectiveDate: "2026-04-01",
        principalPaise: 400_000,
      },
    ],
  });

  assert.equal(result.totalPrincipalReductionPaise, 400_000);
  assert.equal(result.interestPaise, 48_000);
});

test("rounding policies are deterministic at the half-paise boundary", () => {
  const numerator = BigInt(18_250 * 100 * 1);
  const denominator = BigInt(10_000 * 365);

  assert.equal(roundInterestPaise(numerator, denominator, "HALF_UP"), 1);
  assert.equal(roundInterestPaise(numerator, denominator, "HALF_EVEN"), 0);
  assert.equal(roundInterestPaise(numerator, denominator, "CEIL"), 1);
  assert.equal(roundInterestPaise(numerator, denominator, "FLOOR"), 0);

  const halfUp = calculate({
    principalPaise: 18_250,
    dueDate: "2026-01-01",
    asOfDate: "2026-01-02",
    configs: [
      {
        ...ONE_YEAR_CONFIG,
        annualRateBasisPoints: 100,
        dayCountConvention: "ACTUAL_365",
      },
    ],
  });

  assert.equal(halfUp.interestPaise, 1);
});

test("rate parsing uses integer basis points", () => {
  assert.equal(parseBasisPoints("12"), 1200);
  assert.equal(parseBasisPoints("12.25"), 1225);
  assert.equal(parseBasisPoints(12.5), 1250);
  assert.throws(() => parseBasisPoints("12.345"));
  assert.throws(() => parseBasisPoints("100.01"));
});

test("config gaps are rejected instead of applying a silent historical rate", () => {
  assert.throws(() =>
    calculate({
      principalPaise: 1_000_000,
      dueDate: "2026-01-01",
      asOfDate: "2026-07-01",
      configs: [
        { ...ONE_YEAR_CONFIG, effectiveTo: "2026-04-01" },
        {
          ...ONE_YEAR_CONFIG,
          version: 2,
          effectiveFrom: "2026-05-01",
        },
      ],
    })
  );
});

test("ACTUAL_365 uses 180 days for the documented ₹591.78 example", () => {
  const result = calculate({
    principalPaise: 1_000_000,
    dueDate: "2026-01-01",
    asOfDate: "2026-06-30",
    configs: [{ ...ONE_YEAR_CONFIG, dayCountConvention: "ACTUAL_365" }],
  });

  assert.equal(result.chargedDays, 180);
  assert.equal(result.interestPaise, 59_178);
});
