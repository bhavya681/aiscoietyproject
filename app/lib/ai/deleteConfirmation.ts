import type { NextResponse } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import type { AuthUser } from "@/app/lib/auth";
import { connectDB } from "@/app/lib/mongodb";
import Maintenance from "@/app/models/Maintenance";

import {
  consumePendingAction,
  getPendingAction,
  type PendingAction,
} from "./pendingActions";

const EXPLICIT_CONFIRMATION = [
  /^(yes|yeah|yep|yup|sure|ok|okay|confirm|proceed|go ahead|do it|delete it|remove it)[\s.!]*$/i,
  /^(delete it|delete|remove it|remove)[\s.!]*$/i,
];

export function isExplicitDeleteConfirmation(message: string): boolean {
  const normalized = message.trim();
  if (!normalized || normalized.length > 60) return false;
  return EXPLICIT_CONFIRMATION.some((pattern) => pattern.test(normalized));
}

export type DeleteConfirmationOutcome =
  | { handled: false }
  | { handled: true; response: NextResponse };

async function resolveDeleteAction(
  user: AuthUser,
  message: string,
  confirmActionId: string | undefined
): Promise<
  | { kind: "none" }
  | { kind: "invalid" }
  | { kind: "action"; action: PendingAction }
> {
  if (confirmActionId) {
    const action = await getPendingAction(
      confirmActionId,
      user.userId,
      "delete_maintenance",
      user.societyId
    );
    return action ? { kind: "action", action } : { kind: "invalid" };
  }

  return { kind: "none" };
}

export async function handleDeleteConfirmation(options: {
  user: AuthUser;
  message: string;
  confirmActionId?: string;
}): Promise<DeleteConfirmationOutcome> {
  const { user, message, confirmActionId } = options;

  if (confirmActionId) {
    const action = await getPendingAction(
      confirmActionId,
      user.userId,
      "delete_maintenance",
      user.societyId
    );

    if (!action) {
      return {
        handled: true,
        response: apiError(
          "That deletion confirmation is invalid or has expired. Please ask the assistant to delete again.",
          400
        ),
      };
    }

    // Role gate: only admins/owners may execute a deletion.
    if (action.societyRole !== "owner" && action.societyRole !== "admin") {
      return {
        handled: true,
        response: apiError(
          "Only society admins or owners can delete maintenance records.",
          403
        ),
      };
    }

    const consumed = await consumePendingAction(action.id);
    if (!consumed) {
      return {
        handled: true,
        response: apiError(
          "That deletion confirmation has already been used.",
          400
        ),
      };
    }

    await connectDB();
    await Maintenance.deleteOne({ _id: action.maintenanceId });

    return {
      handled: true,
      response: apiSuccess(
        { maintenanceId: action.maintenanceId, source: "confirmation" },
        "Maintenance record deleted.",
        200
      ),
    };
  }

  return { handled: false };
}
