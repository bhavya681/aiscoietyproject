import type { NextResponse } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import type { AuthUser } from "@/app/lib/auth";
import { recordMaintenancePayment } from "@/app/lib/maintenanceService";
import { createPaymentRequest } from "@/app/lib/paymentRequestService";

import {
  consumePendingAction,
  findPendingActionForUser,
  getPendingAction,
  type PendingAction,
} from "./pendingActions";

/**
 * Application-level payment confirmation.
 *
 * This runs BEFORE the model is involved, on purpose:
 *
 *   "Pay my maintenance."   -> the model may only call `request_payment`
 *   "Yes, pay it"          -> this handler executes the payment
 *
 * Because the execution path is here and not behind a tool, no prompt, tool
 * call or model output can trigger a payment without a matching, unexpired
 * pending action that belongs to the authenticated user.
 */

/**
 * Only short, unambiguous affirmatives count as consent.
 *
 * A long message ("yes, but first show me my invoice") deliberately does NOT
 * match, because a payment confirmation should be a deliberate one-liner. The
 * UI's confirm button sends `confirmActionId` and bypasses this text check.
 */
const EXPLICIT_CONFIRMATION = [
  /^(yes|yeah|yep|yup|sure|ok|okay|confirm|proceed|go ahead|do it)[\s.!]*$/i,
  /^(yes|yeah|yep|yup|sure|ok|okay|please|pls)[\s,!.]+(go ahead|proceed|pay it|pay|do it|confirm it|confirm)[\s.!]*$/i,
  /^(pay it|pay|charge me|make the payment)[\s.!]*$/i,
];

export function isExplicitConfirmation(message: string): boolean {
  const normalized = message.trim();

  if (!normalized || normalized.length > 60) {
    return false;
  }

  return EXPLICIT_CONFIRMATION.some((pattern) => pattern.test(normalized));
}

export type ConfirmationOutcome =
  /** The message was not a confirmation; continue to the model. */
  | { handled: false }
  /** A confirmation was given and processed; stop here. */
  | { handled: true; response: NextResponse };

type Resolution =
  | { kind: "none" }
  | { kind: "invalid" }
  | { kind: "action"; action: PendingAction };

/**
 * Resolves `confirmActionId` (from the UI button) or a natural-language
 * "yes" into a pending action owned by `user`.
 */
async function resolvePendingAction(
  user: AuthUser,
  message: string,
  confirmActionId: string | undefined
): Promise<Resolution> {
  if (confirmActionId) {
    const action = await getPendingAction(
      confirmActionId,
      user.userId,
      "pay_maintenance",
      user.societyId
    );

    // An id was supplied but it is unknown, expired, already used, or belongs
    // to another user. Say so rather than quietly falling through to the model.
    return action ? { kind: "action", action } : { kind: "invalid" };
  }

  if (isExplicitConfirmation(message)) {
    const action = await findPendingActionForUser(user.userId, user.societyId);

    return action ? { kind: "action", action } : { kind: "none" };
  }

  return { kind: "none" };
}

export async function handlePaymentConfirmation(options: {
  user: AuthUser;
  message: string;
  confirmActionId?: string;
}): Promise<ConfirmationOutcome> {
  const { user, message, confirmActionId } = options;

  const resolution = await resolvePendingAction(
    user,
    message,
    confirmActionId
  );

  if (resolution.kind === "none") {
    return { handled: false };
  }

  if (resolution.kind === "invalid") {
    return {
      handled: true,
      response: apiError(
        "That payment confirmation is invalid or has already expired. " +
          "Please ask the assistant to pay again.",
        400
      ),
    };
  }

  const { action } = resolution;

  if (!action.societyId && !user.societyId) {
    return {
      handled: true,
      response: apiError(
        "Select an active society before confirming a payment.",
        400
      ),
    };
  }

  // Single use: claim the action before moving any money. If another request
  // consumed it first, stop here instead of paying twice.
  const consumed = await consumePendingAction(action.id);

  if (!consumed) {
    return {
      handled: true,
      response: apiError(
        "That payment confirmation is invalid or has already been used. " +
          "Please ask the assistant to pay again.",
        400
      ),
    };
  }

  const requesterRole: "admin" | "resident" =
    action.societyRole === "owner" || action.societyRole === "admin"
      ? "admin"
      : "resident";

  const societyId = action.societyId ?? user.societyId;
  const result = requesterRole === "resident"
    ? await createPaymentRequest({
        maintenanceId: action.maintenanceId,
        userId: user.userId,
        societyId: societyId ?? "",
        paymentMethod: action.paymentMethod,
        amountPaise: action.amountPaise,
        idempotencyKey: action.id,
      })
    : await recordMaintenancePayment({
        maintenanceId: action.maintenanceId,
        requesterId: user.userId,
        requesterRole,
        paymentMethod: action.paymentMethod,
        societyId,
        amountPaise: action.amountPaise,
        idempotencyKey: action.id,
      });

  if (!result.ok) {
    return {
      handled: true,
      response: apiError(result.message, result.status),
    };
  }

  if ("request" in result) {
    const amountPaise = Number(result.request?.amountPaise ?? 0);
    const amountText = `₹${(amountPaise / 100).toLocaleString("en-IN")}`;
    const pendingMessage = `Payment request submitted for ${amountText} via ${action.paymentMethod.replace("_", " ")}. A society committee member must approve it before your bill changes.`;
    return {
      handled: true,
      response: apiSuccess({
        ui: `root = Answer([intro, note])\nintro = TextBlock(${JSON.stringify(pendingMessage)})\nnote = Callout(${JSON.stringify("Your bill remains pending until approval.")}, "Approval pending", "warning")`,
        paymentRequest: { amountPaise, method: action.paymentMethod, pending: true },
        source: "confirmation",
        toolCalls: [{ name: "request_payment", status: "success" as const }],
      }, pendingMessage, 202),
    };
  }

  const amountText = `₹${result.amount.toLocaleString("en-IN")}`;
  const methodText = action.paymentMethod.replace("_", " ");
  const remainingText = `₹${(result.remainingPaise / 100).toLocaleString("en-IN")}`;

  const settlementText = result.fullySettled
    ? "Your maintenance for that cycle is now marked paid."
    : `${remainingText} is still outstanding on that cycle.`;

  const confirmationMessage =
    `Payment confirmed. ${amountText} was paid via ${methodText} ` +
    `(transaction ${result.transactionId}). ${settlementText}`;

  const ui = [
    "root = Answer([intro, summary, note])",
    `intro = TextBlock(${JSON.stringify(confirmationMessage)})`,
    "summary = StatGrid([paid])",
    `paid = Stat("Payment recorded", ${JSON.stringify(
      amountText
    )}, ${JSON.stringify(`Transaction ${result.transactionId}`)}, "success")`,
    `note = Callout(${JSON.stringify(settlementText)}, "Receipt ready", "success")`,
  ].join("\n");

  return {
    handled: true,
    response: apiSuccess(
      {
        ui,
          payment: {
            transactionId: result.transactionId,
            amount: result.amount,
            method: action.paymentMethod,
            fullySettled: result.fullySettled,
            remainingPaise: result.remainingPaise,
          },
          source: "confirmation",
          toolCalls: [{ name: "request_payment", status: "success" as const }],
      },
      confirmationMessage,
      200
    ),
  };
}
