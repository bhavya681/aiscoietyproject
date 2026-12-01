import { createHash } from "node:crypto";

export const FORMULA_VERSION = "simple-interest-v1" as const;

export const DAY_COUNT_CONVENTIONS = [
  "ACTUAL_365",
  "ACTUAL_360",
  "THIRTY_360",
] as const;

export const ROUNDING_POLICIES = [
  "HALF_UP",
  "HALF_EVEN",
  "CEIL",
  "FLOOR",
] as const;

export type DayCountConvention = (typeof DAY_COUNT_CONVENTIONS)[number];
export type RoundingPolicy = (typeof ROUNDING_POLICIES)[number];

export type InterestConfigSnapshot = {
  version: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  annualRateBasisPoints: number;
  gracePeriodDays: number;
  dayCountConvention: DayCountConvention;
  roundingPolicy: RoundingPolicy;
};

export type PrincipalReduction = {
  allocationId: string;
  effectiveDate: string;
  principalPaise: number;
};

export type CalculateSimpleInterestInput = {
  principalPaise: number;
  dueDate: string;
  asOfDate: string;
  configs: InterestConfigSnapshot[];
  reductions: PrincipalReduction[];
};

export type InterestSegment = {
  periodStart: string;
  periodEnd: string;
  configVersion: number;
  effectiveFrom: string;
  annualRateBasisPoints: number;
  annualRatePercent: string;
  gracePeriodDays: number;
  dayCountConvention: DayCountConvention;
  roundingPolicy: RoundingPolicy;
  days: number;
  openingPrincipalPaise: number;
  principalReductionPaise: number;
  closingPrincipalPaise: number;
  interestPaise: number;
};

export type InterestCalculation = {
  formulaVersion: typeof FORMULA_VERSION;
  configured: boolean;
  principalPaise: number;
  periodStart: string | null;
  periodEnd: string;
  firstAccrualDate: string | null;
  openingPrincipalPaise: number;
  totalPrincipalReductionPaise: number;
  closingPrincipalPaise: number;
  chargedDays: number;
  interestPaise: number;
  configVersions: number[];
  dayCountConvention: DayCountConvention | "MIXED" | "NONE";
  roundingPolicy: RoundingPolicy | "MIXED" | "NONE";
  annualRateBasisPoints: number | "MIXED" | "NONE";
  segments: InterestSegment[];
};

const MS_PER_DAY = 86_400_000;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const RATE_DENOMINATOR = BigInt(10_000);

export function isDayCountConvention(
  value: unknown
): value is DayCountConvention {
  return (
    typeof value === "string" &&
    (DAY_COUNT_CONVENTIONS as readonly string[]).includes(value)
  );
}

export function isRoundingPolicy(value: unknown): value is RoundingPolicy {
  return (
    typeof value === "string" &&
    (ROUNDING_POLICIES as readonly string[]).includes(value)
  );
}

export function parseBasisPoints(value: number | string): number {
  let text: string;

  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError("Invalid annual interest rate.");
    }

    text = String(value);
  } else {
    text = value.trim();
  }

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new RangeError("Invalid annual interest rate.");
  }

  const [percent, fraction = ""] = text.split(".");
  const basisPoints =
    Number(percent) * 100 + Number(fraction.padEnd(2, "0"));

  if (!Number.isSafeInteger(basisPoints) || basisPoints > 10_000) {
    throw new RangeError("Annual interest rate must be between 0 and 100%.");
  }

  return basisPoints;
}

export function basisPointsToPercent(basisPoints: number): string {
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0) {
    throw new RangeError("Invalid basis points value.");
  }

  const rupees = Math.floor(basisPoints / 100);
  const paise = basisPoints % 100;

  return `${rupees}.${String(paise).padStart(2, "0")}`;
}

export function dayFromIso(value: string): number {
  if (typeof value !== "string") {
    throw new RangeError("Invalid UTC date.");
  }

  const match = ISO_DAY.exec(value);

  if (!match) {
    throw new RangeError("Invalid UTC date. Expected YYYY-MM-DD.");
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  const parsed = new Date(timestamp);

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new RangeError("Invalid UTC calendar date.");
  }

  return Math.floor(timestamp / MS_PER_DAY);
}

export function isoFromDay(day: number): string {
  if (!Number.isSafeInteger(day)) {
    throw new RangeError("Invalid day number.");
  }

  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

function isLastDayOfFebruary(year: number, month: number, day: number): boolean {
  if (month !== 2) {
    return false;
  }

  return day === (isLeapYear(year) ? 29 : 28);
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function dayCountBetween(
  startDay: number,
  endDay: number,
  convention: DayCountConvention
): number {
  if (!Number.isSafeInteger(startDay) || !Number.isSafeInteger(endDay)) {
    throw new RangeError("Invalid day numbers.");
  }

  if (endDay < startDay) {
    throw new RangeError("Interest period ends before it starts.");
  }

  if (convention === "ACTUAL_365") {
    return endDay - startDay;
  }

  if (convention === "ACTUAL_360") {
    return endDay - startDay;
  }

  const start = new Date(startDay * MS_PER_DAY);
  const end = new Date(endDay * MS_PER_DAY);
  const startYear = start.getUTCFullYear();
  const startMonth = start.getUTCMonth() + 1;
  const originalStartDay = start.getUTCDate();
  const startWasLastDayOfFebruary = isLastDayOfFebruary(
    startYear,
    startMonth,
    originalStartDay
  );
  const startDayOfMonth =
    originalStartDay === 31 || startWasLastDayOfFebruary
      ? 30
      : originalStartDay;
  const endYear = end.getUTCFullYear();
  const endMonth = end.getUTCMonth() + 1;
  const originalEndDay = end.getUTCDate();
  const endWasLastDayOfFebruary = isLastDayOfFebruary(
    endYear,
    endMonth,
    originalEndDay
  );
  let endDayOfMonth = originalEndDay;

  if (
    (originalEndDay === 31 &&
      (originalStartDay === 30 || originalStartDay === 31)) ||
    (endWasLastDayOfFebruary && startWasLastDayOfFebruary)
  ) {
    endDayOfMonth = 30;
  }

  return (
    360 * (endYear - startYear) +
    30 * (endMonth - startMonth) +
    (endDayOfMonth - startDayOfMonth)
  );
}

export function dayCountDenominator(convention: DayCountConvention): number {
  if (convention === "ACTUAL_365") {
    return 365;
  }

  return 360;
}

export function roundInterestPaise(
  numerator: bigint,
  denominator: bigint,
  policy: RoundingPolicy
): number {
  const zero = BigInt(0);
  const one = BigInt(1);

  if (denominator <= zero) {
    throw new RangeError("Invalid interest denominator.");
  }

  const quotient = numerator / denominator;
  const remainder = numerator % denominator;

  let rounded = quotient;

  if (policy === "CEIL") {
    if (remainder > zero) {
      rounded += one;
    }
  } else if (policy === "FLOOR") {
    rounded = quotient;
  } else {
    const twice = remainder * BigInt(2);

    if (twice > denominator) {
      rounded += one;
    } else if (twice === denominator) {
      if (policy === "HALF_UP") {
        rounded += one;
      } else if (quotient % BigInt(2) === one) {
        rounded += one;
      }
    }
  }

  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Calculated interest exceeds the safe integer range.");
  }

  return Number(rounded);
}

function assertPaise(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer in paise.`);
  }
}

function assertConfig(config: InterestConfigSnapshot): void {
  if (!Number.isSafeInteger(config.version) || config.version < 1) {
    throw new RangeError("Invalid configuration version.");
  }

  if (
    !Number.isSafeInteger(config.annualRateBasisPoints) ||
    config.annualRateBasisPoints < 0 ||
    config.annualRateBasisPoints > 10_000
  ) {
    throw new RangeError("Invalid annual interest rate.");
  }

  if (
    !Number.isSafeInteger(config.gracePeriodDays) ||
    config.gracePeriodDays < 0
  ) {
    throw new RangeError("Invalid grace period.");
  }

  if (!isDayCountConvention(config.dayCountConvention)) {
    throw new RangeError("Invalid day-count convention.");
  }

  if (!isRoundingPolicy(config.roundingPolicy)) {
    throw new RangeError("Invalid rounding policy.");
  }
}

type ConfigWindow = {
  config: InterestConfigSnapshot;
  startDay: number;
  endDay: number;
};

function configWindows(
  configs: InterestConfigSnapshot[],
  dueDay: number,
  asOfDay: number
): ConfigWindow[] {
  if (configs.length === 0) {
    return [];
  }

  const parsed = configs
    .map((config) => {
      assertConfig(config);

      const startDay = dayFromIso(config.effectiveFrom);
      const endDay = config.effectiveTo
        ? dayFromIso(config.effectiveTo)
        : Number.POSITIVE_INFINITY;

      if (!Number.isFinite(endDay) && config.effectiveTo) {
        throw new RangeError("Invalid configuration effective date.");
      }

      if (endDay <= startDay) {
        throw new RangeError(
          "Configuration end date must be after its effective date."
        );
      }

      return { config, startDay, endDay };
    })
    .filter((window) => window.startDay < asOfDay && window.endDay > dueDay)
    .sort((left, right) => left.startDay - right.startDay);

  for (let index = 0; index < parsed.length; index += 1) {
    const current = parsed[index];

    if (index > 0 && current.startDay !== parsed[index - 1].endDay) {
      throw new RangeError(
        "Interest configurations must form a continuous, non-overlapping history."
      );
    }
  }

  if (parsed.length > 0) {
    if (parsed[0].startDay > dueDay) {
      throw new RangeError(
        "No interest configuration was effective on the bill due date."
      );
    }

    const last = parsed[parsed.length - 1];

    if (last.endDay < asOfDay) {
      throw new RangeError(
        "No interest configuration is effective for the full calculation period."
      );
    }
  }

  return parsed.map((window) => ({
    config: window.config,
    startDay: Math.max(window.startDay, dueDay),
    endDay: Math.min(window.endDay, asOfDay),
  }));
}

function unique(values: number[]): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}

function uniqueLabels(values: string[]): string[] {
  return [...new Set(values)];
}

export function calculateSimpleInterest(
  input: CalculateSimpleInterestInput
): InterestCalculation {
  assertPaise(input.principalPaise, "Principal");

  if (!Array.isArray(input.configs) || !Array.isArray(input.reductions)) {
    throw new RangeError("Invalid interest calculation input.");
  }

  const dueDay = dayFromIso(input.dueDate);
  const asOfDay = dayFromIso(input.asOfDate);

  if (asOfDay <= dueDay) {
    return emptyCalculation(input.principalPaise, input.asOfDate);
  }

  const windows = configWindows(input.configs, dueDay, asOfDay);

  if (windows.length === 0) {
    return emptyCalculation(input.principalPaise, input.asOfDate);
  }

  const seenAllocations = new Set<string>();
  const reductions = input.reductions
    .filter((reduction) => {
      if (
        typeof reduction.allocationId !== "string" ||
        !reduction.allocationId
      ) {
        throw new RangeError("Invalid principal reduction allocation id.");
      }

      assertPaise(reduction.principalPaise, "Principal reduction");

      if (seenAllocations.has(reduction.allocationId)) {
        return false;
      }

      seenAllocations.add(reduction.allocationId);

      return reduction.principalPaise > 0;
    })
    .map((reduction) => ({
      allocationId: reduction.allocationId,
      day: dayFromIso(reduction.effectiveDate),
      principalPaise: reduction.principalPaise,
    }))
    .filter((reduction) => reduction.day <= asOfDay)
    .sort(
      (left, right) =>
        left.day - right.day ||
        left.allocationId.localeCompare(right.allocationId)
    );

  const segments: InterestSegment[] = [];
  let cursor = dueDay;

  for (const window of windows) {
    const windowEnd = Math.max(cursor, window.endDay);
    const start = Math.max(cursor, window.startDay);
    const end = windowEnd;

    if (end <= start) {
      continue;
    }

    const accrualStart = Math.max(
      start,
      dueDay + window.config.gracePeriodDays
    );
    cursor = windowEnd;

    if (accrualStart >= end) {
      continue;
    }

    const boundaries = unique([
      accrualStart,
      ...reductions
        .filter(
          (reduction) => reduction.day > accrualStart && reduction.day < end
        )
        .map((reduction) => reduction.day),
      end,
    ]);

    for (let index = 0; index < boundaries.length - 1; index += 1) {
      const segmentStart = boundaries[index];
      const segmentEnd = boundaries[index + 1];
      const openingPrincipalPaise = Math.max(
        0,
        input.principalPaise -
          reductions
            .filter((reduction) => reduction.day <= segmentStart)
            .reduce((total, reduction) => total + reduction.principalPaise, 0)
      );
      const closingPrincipalPaise = Math.max(
        0,
        openingPrincipalPaise -
          reductions
            .filter(
              (reduction) =>
                reduction.day > segmentStart && reduction.day <= segmentEnd
            )
            .reduce((total, reduction) => total + reduction.principalPaise, 0)
        );
      const days = dayCountBetween(
        segmentStart,
        segmentEnd,
        window.config.dayCountConvention
      );
      const denominator =
        RATE_DENOMINATOR *
        BigInt(dayCountDenominator(window.config.dayCountConvention));
      const numerator =
        BigInt(openingPrincipalPaise) *
        BigInt(window.config.annualRateBasisPoints) *
        BigInt(days);
      const interestPaise = roundInterestPaise(
        numerator,
        denominator,
        window.config.roundingPolicy
      );

      segments.push({
        periodStart: isoFromDay(segmentStart),
        periodEnd: isoFromDay(segmentEnd),
        configVersion: window.config.version,
        effectiveFrom: window.config.effectiveFrom,
        annualRateBasisPoints: window.config.annualRateBasisPoints,
        annualRatePercent: basisPointsToPercent(
          window.config.annualRateBasisPoints
        ),
        gracePeriodDays: window.config.gracePeriodDays,
        dayCountConvention: window.config.dayCountConvention,
        roundingPolicy: window.config.roundingPolicy,
        days,
        openingPrincipalPaise,
        principalReductionPaise: openingPrincipalPaise - closingPrincipalPaise,
        closingPrincipalPaise,
        interestPaise,
      });
    }
  }

  const chargedSegments = segments.filter(
    (segment) => segment.interestPaise > 0 || segment.days > 0
  );
  const configVersions = uniqueLabels(
    chargedSegments.map((segment) => String(segment.configVersion))
  )
    .map(Number)
    .sort((left, right) => left - right);
  const conventions = uniqueLabels(
    segments.map((segment) => segment.dayCountConvention)
  );
  const policies = uniqueLabels(segments.map((segment) => segment.roundingPolicy));
  const rates = uniqueLabels(
    segments.map((segment) => String(segment.annualRateBasisPoints))
  );

  return {
    formulaVersion: FORMULA_VERSION,
    configured: true,
    principalPaise: input.principalPaise,
    periodStart: segments.length ? segments[0].periodStart : null,
    periodEnd: input.asOfDate,
    firstAccrualDate: segments.length ? segments[0].periodStart : null,
    openingPrincipalPaise: segments.length
      ? segments[0].openingPrincipalPaise
      : 0,
    totalPrincipalReductionPaise: segments.reduce(
      (total, segment) => total + segment.principalReductionPaise,
      0
    ),
    closingPrincipalPaise: segments.length
      ? segments[segments.length - 1].closingPrincipalPaise
      : 0,
    chargedDays: segments.reduce((total, segment) => total + segment.days, 0),
    interestPaise: segments.reduce(
      (total, segment) => total + segment.interestPaise,
      0
    ),
    configVersions,
    dayCountConvention:
      conventions.length === 0
        ? "NONE"
        : conventions.length === 1
          ? (conventions[0] as DayCountConvention)
          : "MIXED",
    roundingPolicy:
      policies.length === 0
        ? "NONE"
        : policies.length === 1
          ? (policies[0] as RoundingPolicy)
          : "MIXED",
    annualRateBasisPoints:
      rates.length === 0 ? "NONE" : rates.length === 1 ? Number(rates[0]) : "MIXED",
    segments,
  };
}

export function zeroInterestCalculation(
  principalPaise: number,
  asOfDate: string
): InterestCalculation {
  return emptyCalculation(principalPaise, asOfDate);
}

function emptyCalculation(
  principalPaise: number,
  asOfDate: string
): InterestCalculation {
  return {
    formulaVersion: FORMULA_VERSION,
    configured: false,
    principalPaise,
    periodStart: null,
    periodEnd: asOfDate,
    firstAccrualDate: null,
    openingPrincipalPaise: 0,
    totalPrincipalReductionPaise: 0,
    closingPrincipalPaise: 0,
    chargedDays: 0,
    interestPaise: 0,
    configVersions: [],
    dayCountConvention: "NONE",
    roundingPolicy: "NONE",
    annualRateBasisPoints: "NONE",
    segments: [],
  };
}

export function calculationReference(input: {
  formulaVersion: string;
  societyId: string;
  billId: string;
  dueDate: string;
  asOfDate: string;
  principalPaise: number;
  configs: InterestConfigSnapshot[];
  reductions: PrincipalReduction[];
  interestPaise: number;
}): string {
  const canonical = {
    formulaVersion: input.formulaVersion,
    societyId: input.societyId,
    billId: input.billId,
    dueDate: input.dueDate,
    asOfDate: input.asOfDate,
    principalPaise: input.principalPaise,
    configs: [...input.configs]
      .map((config) => ({
        version: config.version,
        effectiveFrom: config.effectiveFrom,
        effectiveTo: config.effectiveTo,
        annualRateBasisPoints: config.annualRateBasisPoints,
        gracePeriodDays: config.gracePeriodDays,
        dayCountConvention: config.dayCountConvention,
        roundingPolicy: config.roundingPolicy,
      }))
      .sort((left, right) => left.effectiveFrom.localeCompare(right.effectiveFrom)),
    reductions: [...input.reductions]
      .map((reduction) => ({
        allocationId: reduction.allocationId,
        effectiveDate: reduction.effectiveDate,
        principalPaise: reduction.principalPaise,
      }))
      .sort((left, right) =>
        left.allocationId.localeCompare(right.allocationId)
      ),
    interestPaise: input.interestPaise,
  };

  return createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}
