import { NextResponse, type NextRequest } from "next/server";

import { apiError } from "@/app/lib/apiResponse";
import { type AuthUser } from "@/app/lib/auth";
import { getCurrentAuthenticatedUser } from "@/app/lib/sessionAuth";
import {
  askMaintenanceAssistant,
  type ChatMessage,
} from "@/app/lib/ai/maintenanceAssistant";
import { handlePaymentConfirmation } from "@/app/lib/ai/paymentConfirmation";
import { handleDeleteConfirmation } from "@/app/lib/ai/deleteConfirmation";
import { getSocietyContext } from "@/app/lib/society";

const MAX_MESSAGE_LENGTH = 1_000;
const MAX_HISTORY_MESSAGES = 20;

/** Detects Gemini/provider quota errors so we can return a helpful 429. */
function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const { status, message, name } = error as {
    status?: number;
    message?: string;
    name?: string;
  };

  if (status === 429) {
    return true;
  }

  return (
    typeof message === "string" &&
    (message.includes("429") ||
      message.toLowerCase().includes("quota") ||
      name === "RateLimitQuotaExhaustedError")
  );
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== "object") {
    return false;
  }

  const { role, content } = value as Record<string, unknown>;

  return (
    (role === "user" || role === "assistant") &&
    typeof content === "string" &&
    content.length > 0
  );
}

export async function POST(request: NextRequest) {
  try {
    // The acting user comes from the verified JWT, never from the body.
    const user = await getCurrentAuthenticatedUser(request);

    if (!user) {
      return apiError("Authentication required.", 401);
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return apiError("Invalid request body.", 400);
    }

    const { message, history, confirmActionId } = body as Record<string, unknown>;

    if (typeof message !== "string" || !message.trim()) {
      return apiError("A message is required.", 400);
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return apiError("Message is too long.", 400);
    }

    const question = message.trim();

    // Tools must only ever read the active society's rows. Policy answers do
    // not need a society, so a missing one is not fatal here.
    const societyResult = await getSocietyContext(request);

    const actingUser: AuthUser = societyResult.ok
      ? {
          ...user,
          societyId: societyResult.context.societyId,
          societyRole: societyResult.context.membershipRole,
        }
      : user;

    /*
     * ------------------------------------------------------------------
     * STEP 1 — Application-level payment confirmation.
     *
     * This happens before the model is consulted. The assistant can only
     * *propose* a payment (request_payment); executing it is this handler's
     * job, and only for a pending action owned by this user.
     * ------------------------------------------------------------------
     */
    const confirmation = await handlePaymentConfirmation({
      user: actingUser,
      message: question,
      confirmActionId:
        typeof confirmActionId === "string" && confirmActionId
          ? confirmActionId
          : undefined,
    });

    if (confirmation.handled) {
      return confirmation.response;
    }

    /*
     * ------------------------------------------------------------------
     * STEP 1b — Destructive-action confirmation (delete).
     *
     * A society admin/owner can ask the assistant to delete a maintenance
     * record. The assistant proposes a pending delete action; executing it
     * happens here only for a pending, unexpired, user-owned action and only
     * when the requester holds an admin/owner role.
     * ------------------------------------------------------------------
     */
    const deleteConfirmation = await handleDeleteConfirmation({
      user: actingUser,
      message: question,
      confirmActionId:
        typeof confirmActionId === "string" && confirmActionId
          ? confirmActionId
          : undefined,
    });

    if (deleteConfirmation.handled) {
      return deleteConfirmation.response;
    }

    /*
     * ------------------------------------------------------------------
     * STEP 2 — RAG + tool-calling loop.
     * ------------------------------------------------------------------
     */
    const result = await askMaintenanceAssistant({
      question,
      user: actingUser,
      history: Array.isArray(history)
        ? history.filter(isChatMessage).slice(-MAX_HISTORY_MESSAGES)
        : [],
    });

    return NextResponse.json(
      {
        success: true,
        message: result.message,
        ui: result.ui,
        toolCalls: result.toolCalls,
        source: result.source,
        // Non-null only when the assistant is waiting for the resident to
        // confirm a payment. The client renders a confirm button for it.
        confirmation: result.confirmation,
        report: result.report ?? null,
      },
      { status: 200 }
    );
  } catch (error) {
    // Never leak stack traces or provider internals to the client.
    console.error("AI chat error:", error);

    // The Gemini free tier is rate limited per model. Tell the client to retry
    // rather than reporting an opaque server error.
    if (isRateLimitError(error)) {
      return apiError(
        "The assistant is receiving too many requests right now. Please wait a moment and try again.",
        429
      );
    }

    return apiError(
      "The AI assistant is temporarily unavailable. Please try again.",
      503
    );
  }
}
