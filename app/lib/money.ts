export const INR_CURRENCY = "INR";

export function rupeesToPaise(value: number | string): number {
  let text: string;

  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError("Invalid rupee amount.");
    }
    // Use the decimal representation instead of toFixed(), which silently
    // rounds amounts such as 1.005 and can change the amount being charged.
    text = String(value);
  } else {
    text = value.trim();
  }

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new RangeError("Invalid rupee amount.");
  }

  const [rupees, paise = ""] = text.split(".");
  const total = Number(rupees) * 100 + Number(paise.padEnd(2, "0"));

  if (!Number.isSafeInteger(total) || total < 0) {
    throw new RangeError("Invalid rupee amount.");
  }

  return total;
}

export function paiseToRupees(paise: number): number {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new RangeError("Invalid paise amount.");
  }

  return paise / 100;
}

export function sumPaise(values: number[]): number {
  return values.reduce((total, value) => {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError("Invalid paise amount.");
    }

    const next = total + value;

    if (!Number.isSafeInteger(next)) {
      throw new RangeError("Paise total exceeds the safe integer range.");
    }

    return next;
  }, 0);
}

export function formatINRFromPaise(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: INR_CURRENCY,
    maximumFractionDigits: 2,
  }).format(paiseToRupees(paise));
}
