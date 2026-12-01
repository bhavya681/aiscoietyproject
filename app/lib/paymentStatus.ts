export type ReversalAwarePayment = {
  status?: string | null;
  reversedAt?: Date | string | null;
  reversalReference?: string | null;
};

export function isPaymentReversed(payment: ReversalAwarePayment): boolean {
  return (
    payment.status === "reversed" ||
    payment.reversedAt !== null &&
      payment.reversedAt !== undefined ||
    Boolean(payment.reversalReference)
  );
}

export function effectivePaymentStatus(
  payment: ReversalAwarePayment
): "pending" | "success" | "failed" | "reversed" {
  if (isPaymentReversed(payment)) {
    return "reversed";
  }

  if (
    payment.status === "pending" ||
    payment.status === "failed" ||
    payment.status === "success"
  ) {
    return payment.status;
  }

  return "pending";
}

export function activePaymentFilter(): Record<string, unknown> {
  return {
    status: "success",
    reversedAt: null,
    reversalReference: { $in: [null, ""] },
  };
}
