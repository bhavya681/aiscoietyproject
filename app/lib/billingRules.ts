export type BillingPeriodParts = {
  year: number;
  month: number;
};

export function parseBillingPeriod(period: string): BillingPeriodParts | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period.trim());

  if (!match) {
    return null;
  }

  return {
    year: Number(match[1]),
    month: Number(match[2]),
  };
}

export function isValidBillingPeriod(period: string): boolean {
  return parseBillingPeriod(period) !== null;
}

export function billingPeriodFromDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");

  return `${year}-${month}`;
}

export function financialYearForPeriod(period: string): string {
  const parts = parseBillingPeriod(period);

  if (!parts) {
    throw new RangeError("Invalid billing period.");
  }

  return parts.month >= 4
    ? `${parts.year}-${parts.year + 1}`
    : `${parts.year - 1}-${parts.year}`;
}
