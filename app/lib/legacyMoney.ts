export type LegacyAmountResult =
  | { ok: true; paise: number; normalized: boolean }
  | { ok: false; reason: string };

export function normalizeLegacyAmountResult(value: unknown): LegacyAmountResult {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) {
      return { ok: false, reason: "Amount is not a non-negative finite number." };
    }

    const directPaise = value * 100;

    if (Number.isSafeInteger(directPaise)) {
      return {
        ok: true,
        paise: directPaise,
        normalized: false,
      };
    }

    const fixed = value.toFixed(2);
    const paise = Math.round(Number(fixed) * 100);

    if (!Number.isSafeInteger(paise)) {
      return { ok: false, reason: "Amount exceeds the safe integer range." };
    }

    return { ok: true, paise, normalized: true };
  }

  if (typeof value === "string") {
    const text = value.trim();

    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
      return { ok: false, reason: "Amount must be rupees with at most 2 decimals." };
    }

    const [rupees, fraction = ""] = text.split(".");
    const paise =
      Number(rupees) * 100 + Number((fraction + "00").slice(0, 2));

    if (!Number.isSafeInteger(paise)) {
      return { ok: false, reason: "Amount exceeds the safe integer range." };
    }

    return { ok: true, paise, normalized: true };
  }

  return { ok: false, reason: "Amount has an unsupported type." };
}

export function normalizeLegacyAmountToPaise(value: unknown): number {
  const result = normalizeLegacyAmountResult(value);

  if (!result.ok) {
    throw new RangeError(result.reason);
  }

  return result.paise;
}
