import { randomUUID } from "node:crypto";

// no session type needed in service after fail-closed transactions

import { writeAuditLog } from "@/app/lib/audit";
import { isValidObjectId, type AuthRole } from "@/app/lib/auth";
import { runInTransaction } from "@/app/lib/dbTransaction";
import {
  IdempotencyConflictError,
  withIdempotency,
} from "@/app/lib/idempotency";
import { billPipelineUpdate, syncBillMirror } from "@/app/lib/billIntegrity";
import { normalizeLegacyAmountToPaise } from "@/app/lib/legacyMoney";
import { paiseToRupees } from "@/app/lib/money";
import { paymentDedupeKey } from "@/app/lib/paymentDedupe";
import { isPeriodLocked } from "@/app/lib/financialPeriodLocking";
import { billingPeriodFromDate } from "@/app/lib/billingRules";
import Bill from "@/app/models/Bill";
import Invoice from "@/app/models/Invoice";
import Maintenance from "@/app/models/Maintenance";
import Payment from "@/app/models/Payment";
import PaymentAllocation from "@/app/models/PaymentAllocation";

export const PAYMENT_METHODS = [
  "upi",
  "bank_transfer",
  "cash",
  "cheque",
  "other",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

class PaymentConflictError extends Error {}

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return (
    typeof value === "string" &&
    (PAYMENT_METHODS as readonly string[]).includes(value)
  );
}

type PaymentExecution =
  | {
      ok: true;
      amount: number;
      amountPaise: number;
      transactionId: string;
      paymentId: string;
      maintenanceId: string;
      billId?: string;
      allocationId?: string;
      fullySettled: boolean;
      remainingPaise: number;
    }
  | {
      ok: false;
      status: 400 | 403 | 404 | 409 | 500;
      message: string;
    };

export type RecordPaymentResult = PaymentExecution & { replayed: boolean };

export async function recordMaintenancePayment(options: {
  maintenanceId: string;
  requesterId: string;
  requesterRole: AuthRole;
  paymentMethod: PaymentMethod;
  societyId?: string;
  amountPaise?: number;
  idempotencyKey?: string;
  requestId?: string;
}): Promise<RecordPaymentResult> {
  const {
    maintenanceId,
    requesterId,
    requesterRole,
    paymentMethod,
    societyId,
    amountPaise,
    idempotencyKey,
    requestId,
  } = options;

  if (amountPaise !== undefined && !Number.isSafeInteger(amountPaise)) {
    return {
      ok: false,
      status: 400,
      message: "Invalid payment amount.",
      replayed: false,
    };
  }

  if (!isPaymentMethod(paymentMethod)) {
    return {
      ok: false,
      status: 400,
      message: "Invalid payment method.",
      replayed: false,
    };
  }

  const execute = async (): Promise<PaymentExecution> =>
    runInTransaction(async (session) => {
      const ownerFilter: Record<string, unknown> =
        requesterRole === "admin"
          ? { _id: maintenanceId }
          : { _id: maintenanceId, userId: requesterId };

      const maintenance = await Maintenance.findOne(ownerFilter).session(session);

      if (!maintenance) {
        return {
          ok: false as const,
          status: 404 as const,
          message: "Maintenance record not found.",
        };
      }

      // A bill-backed record must always use its bill as the source of truth,
      // even when the caller has no active society context.
      const maintenanceSocietyId = maintenance.societyId
        ? String(maintenance.societyId)
        : "";

      if (societyId && maintenanceSocietyId !== societyId) {
        return {
          ok: false as const,
          status: 404 as const,
          message: "Maintenance record not found.",
        };
      }

      const billingPeriod = billingPeriodFromDate(maintenance.dueDate);
      const locked = await isPeriodLocked(maintenanceSocietyId, billingPeriod);
      if (locked) {
        return {
          ok: false as const,
          status: 409 as const,
          message: "This financial period is locked. Payments cannot be recorded for locked periods. Contact platform administrator.",
        };
      }

      const bill = maintenance.billId
        ? await Bill.findOne({
            _id: maintenance.billId,
            ...(maintenance.societyId
              ? { societyId: maintenance.societyId }
              : societyId
                ? { societyId }
                : {}),
          }).session(session)
        : null;

      if (maintenance.billId && !bill) {
        return {
          ok: false as const,
          status: 409 as const,
          message: "The bill linked to this record could not be found.",
        };
      }

      let legacyOutstandingPaise = 0;

      if (!bill) {
        try {
          legacyOutstandingPaise = normalizeLegacyAmountToPaise(
            maintenance.pendingAmount
          );
        } catch {
          return {
            ok: false as const,
            status: 409 as const,
            message:
              "The legacy maintenance balance is invalid and must be normalized before payment.",
          };
        }
      }

      const interestDuePaise = bill
        ? Math.max(
            0,
            bill.interestPaise -
              bill.paidInterestPaise -
              bill.waivedInterestPaise
          )
        : 0;
      const penaltyDuePaise = bill
        ? Math.max(
            0,
            Number((bill as any).penaltyPaise ?? 0) -
              Number((bill as any).paidPenaltyPaise ?? 0) -
              Number((bill as any).waivedPenaltyPaise ?? 0)
          )
        : 0;
      const outstandingPaise = bill
        ? bill.outstandingPrincipalPaise + interestDuePaise + penaltyDuePaise
        : legacyOutstandingPaise;

      if (maintenance.status === "paid" || outstandingPaise <= 0) {
        return {
          ok: false as const,
          status: 409 as const,
          message: "There is nothing left to pay on this record.",
        };
      }

      const requestedPaise = amountPaise ?? outstandingPaise;

      if (!Number.isSafeInteger(requestedPaise) || requestedPaise <= 0) {
        return {
          ok: false as const,
          status: 400 as const,
          message: "Invalid payment amount.",
        };
      }

      if (requestedPaise > outstandingPaise) {
        return {
          ok: false as const,
          status: 409 as const,
          message: "Payment amount exceeds the outstanding balance.",
        };
      }

      // Allocation order: principal -> interest -> penalty (never charge interest on penalty)
      const principalPaise = bill
        ? Math.min(requestedPaise, bill.outstandingPrincipalPaise)
        : requestedPaise;
      const afterPrincipal = requestedPaise - principalPaise;
      const interestPaise = bill ? Math.min(afterPrincipal, interestDuePaise) : 0;
      const penaltyPaise = bill ? afterPrincipal - interestPaise : 0;
      const transactionId = `TXN${Date.now()}-${randomUUID()
        .slice(0, 8)
        .toUpperCase()}`;

      let remainingPrincipalPaise = 0;
      let remainingInterestPaise = 0;
      let remainingPenaltyPaise = 0;

      if (bill) {
        const updatedBill = await Bill.findOneAndUpdate(
          {
            _id: bill._id,
            societyId: bill.societyId,
            outstandingPrincipalPaise: { $gte: principalPaise },
            $expr: {
              $and: [
                {
                  $gte: [
                    {
                      $subtract: [
                        "$interestPaise",
                        { $add: ["$paidInterestPaise", "$waivedInterestPaise"] },
                      ],
                    },
                    interestPaise,
                  ],
                },
                {
                  $gte: [
                    {
                      $subtract: [
                        "$penaltyPaise",
                        { $add: ["$paidPenaltyPaise", "$waivedPenaltyPaise"] },
                      ],
                    },
                    penaltyPaise,
                  ],
                },
              ],
            },
          },
          billPipelineUpdate(
            {
              paidPrincipalPaise: principalPaise,
              paidInterestPaise: interestPaise,
              paidPenaltyPaise: penaltyPaise,
              outstandingPrincipalPaise: -principalPaise,
            }
          ) as never,
          { new: true, session, updatePipeline: true }
        );

        if (!updatedBill) {
          throw new PaymentConflictError(
            "The bill balance changed before the payment was recorded. Please try again."
          );
        }

        remainingPrincipalPaise = updatedBill.outstandingPrincipalPaise;
        remainingInterestPaise = Math.max(
          0,
          updatedBill.interestPaise -
            updatedBill.paidInterestPaise -
            updatedBill.waivedInterestPaise
        );
        remainingPenaltyPaise = Math.max(
          0,
          Number((updatedBill as any).penaltyPaise ?? 0) -
            Number((updatedBill as any).paidPenaltyPaise ?? 0) -
            Number((updatedBill as any).waivedPenaltyPaise ?? 0)
        );

        const settled =
          remainingPrincipalPaise === 0 && remainingInterestPaise === 0 && remainingPenaltyPaise === 0;

        await Bill.updateOne(
          { _id: bill._id, societyId: bill.societyId },
          {
            $set: {
              status: settled ? "paid" : "partially_paid",
              paymentStatus: settled ? "paid" : "partial",
            },
          },
          { session: session ?? undefined }
        );
      } else {
        // Legacy records have no interest ledger; the outstanding amount is
        // simply the amount still showing as pending.
        remainingPrincipalPaise = legacyOutstandingPaise - requestedPaise;
      }

      const remainingPaise = remainingPrincipalPaise + remainingInterestPaise + remainingPenaltyPaise;
      const fullySettled = remainingPaise === 0;

      const updatedMaintenance = await Maintenance.findOneAndUpdate(
        { _id: maintenance._id, status: { $ne: "paid" } },
        {
          $set: {
            pendingAmount: paiseToRupees(remainingPaise),
            paymentMethod,
            ...(fullySettled
              ? { status: "paid", paidAt: new Date() }
              : bill
                ? {}
                : { status: "pending" }),
          },
        },
        { new: true, session: session ?? undefined }
      );

      if (!updatedMaintenance) {
        throw new PaymentConflictError(
          "This record was already paid. Please refresh and try again."
        );
      }

      if (bill) {
        await syncBillMirror(String(bill.societyId), String(bill._id), session as any);
      }

      const payments = await Payment.create(
        [
          {
            userId: maintenance.userId,
            societyId: maintenance.societyId ?? societyId ?? null,
            maintenanceId: maintenance._id,
            billId: bill?._id ?? null,
            amount: paiseToRupees(requestedPaise),
            amountPaise: requestedPaise,
            paymentMethod,
            verificationStatus: "unverified",
            status: "success",
            transactionId,
            idempotencyKey: dedupeKey,
          },
        ],
        { session: session ?? undefined }
      );

      let allocationId: string | undefined;

      if (bill) {
        const allocations = await PaymentAllocation.create(
          [
            {
              billId: bill._id,
              paymentId: payments[0]._id,
              userId: maintenance.userId,
              societyId: bill.societyId,
              principalPaise,
              interestPaise,
              penaltyPaise,
              totalPaise: requestedPaise,
              allocationDate: new Date(),
            },
          ],
          { session: session ?? undefined }
        );

        allocationId = String(allocations[0]._id);
      }

      if (fullySettled) {
        const invoiceFilter: Record<string, unknown> = {
          maintenanceId: maintenance._id,
          status: { $ne: "paid" },
        };

        if (bill) {
          invoiceFilter.billId = bill._id;
        }

        await Invoice.updateMany(
          invoiceFilter,
          { $set: { status: "paid" } },
          { session: session ?? undefined }
        );
      }

      const auditSocietyId = String(maintenance.societyId ?? societyId ?? "");

      if (isValidObjectId(auditSocietyId)) {
        await writeAuditLog(
          {
            societyId: auditSocietyId,
            actorId: requesterId,
            action: bill ? "payment.allocated" : "payment.recorded",
            entityType: "Payment",
            entityId: String(payments[0]._id),
            after: {
              transactionId,
              amountPaise: requestedPaise,
              principalPaise,
              interestPaise,
              penaltyPaise,
              paymentMethod,
              maintenanceId: String(maintenance._id),
              billId: bill ? String(bill._id) : null,
              allocationId: allocationId ?? null,
            },
            requestId,
          },
          session
        );
      }

      return {
        ok: true as const,
        amount: paiseToRupees(requestedPaise),
        amountPaise: requestedPaise,
        transactionId,
        paymentId: String(payments[0]._id),
        maintenanceId: String(maintenance._id),
        billId: bill ? String(bill._id) : undefined,
        allocationId,
        fullySettled,
        remainingPaise,
      };
    });

  const suppliedKey = idempotencyKey?.trim();
  const dedupeKey =
    suppliedKey ||
    paymentDedupeKey({
      requesterId,
      maintenanceId,
      societyId: societyId ?? "",
      paymentMethod,
    });

  try {
    const wrapped = await withIdempotency(
      {
        scope: "maintenance_payment",
        key: dedupeKey,
        userId: requesterId,
        societyId,
        requestPayload: {
          maintenanceId,
          amountPaise: amountPaise ?? null,
          paymentMethod,
          societyId: societyId ?? null,
        },
        treatResultAsFailure: (result) => !result.ok,
      },
      execute
    );

    return { ...wrapped.result, replayed: wrapped.replayed };
  } catch (error) {
    if (
      error instanceof IdempotencyConflictError ||
      error instanceof PaymentConflictError
    ) {
      return {
        ok: false,
        status: 409,
        message: error.message,
        replayed: false,
      };
    }

    console.error("Payment recording error:", error);

    return {
      ok: false,
      status: 500,
      message: "Internal server error.",
      replayed: false,
    };
  }
}
