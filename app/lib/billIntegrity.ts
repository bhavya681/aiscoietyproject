import type { ClientSession } from "mongoose";

import { paiseToRupees } from "@/app/lib/money";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";

export const BILL_PAISE_FIELDS = [
  "principalPaise",
  "paidPrincipalPaise",
  "outstandingPrincipalPaise",
  "interestPaise",
  "paidInterestPaise",
  "waivedInterestPaise",
  "penaltyPaise",
  "paidPenaltyPaise",
  "waivedPenaltyPaise",
] as const;

export type BillPaiseField = (typeof BILL_PAISE_FIELDS)[number];
export type BillDelta = Partial<Record<BillPaiseField, number>>;

export function totalPayablePaiseFrom(
  principalPaise: number,
  interestPaise: number,
  penaltyPaise = 0
): number {
  return principalPaise + interestPaise + penaltyPaise;
}

export function interestDuePaiseFrom(
  interestPaise: number,
  paidInterestPaise: number,
  waivedInterestPaise: number
): number {
  return Math.max(0, interestPaise - paidInterestPaise - waivedInterestPaise);
}

export function penaltyDuePaiseFrom(
  penaltyPaise: number,
  paidPenaltyPaise: number,
  waivedPenaltyPaise: number
): number {
  return Math.max(0, penaltyPaise - paidPenaltyPaise - waivedPenaltyPaise);
}

export function outstandingPaiseFrom(bill: {
  outstandingPrincipalPaise: number;
  interestPaise: number;
  paidInterestPaise: number;
  waivedInterestPaise: number;
  penaltyPaise: number;
  paidPenaltyPaise: number;
  waivedPenaltyPaise: number;
}): number {
  return (
    bill.outstandingPrincipalPaise +
    interestDuePaiseFrom(
      bill.interestPaise,
      bill.paidInterestPaise,
      bill.waivedInterestPaise
    ) +
    penaltyDuePaiseFrom(
      bill.penaltyPaise,
      bill.paidPenaltyPaise,
      bill.waivedPenaltyPaise
    )
  );
}

export function billPipelineUpdate(
  delta: BillDelta,
  extra: Record<string, unknown> = {}
): unknown[] {
  const set: Record<string, unknown> = {};

  for (const field of BILL_PAISE_FIELDS) {
    const amount = delta[field];

    if (typeof amount === "number") {
      set[field] = { $add: [`$${field}`, amount] };
    }
  }

  const interestPaise = set.interestPaise ?? "$interestPaise";
  const paidInterestPaise = set.paidInterestPaise ?? "$paidInterestPaise";
  const waivedInterestPaise = set.waivedInterestPaise ?? "$waivedInterestPaise";
  const outstandingPrincipalPaise =
    set.outstandingPrincipalPaise ?? "$outstandingPrincipalPaise";
  const principalPaise = set.principalPaise ?? "$principalPaise";

  const penaltyPaise = set.penaltyPaise ?? { $ifNull: ["$penaltyPaise", 0] };
  const paidPenaltyPaise = set.paidPenaltyPaise ?? { $ifNull: ["$paidPenaltyPaise", 0] };
  const waivedPenaltyPaise = set.waivedPenaltyPaise ?? { $ifNull: ["$waivedPenaltyPaise", 0] };

  set.totalPayablePaise = { $add: [principalPaise, { $add: [interestPaise, penaltyPaise] }] };
  set.outstandingPaise = {
    $add: [
      outstandingPrincipalPaise,
      {
        $add: [
          {
            $max: [
              0,
              {
                $subtract: [
                  interestPaise,
                  { $add: [paidInterestPaise, waivedInterestPaise] },
                ],
              },
            ],
          },
          {
            $max: [
              0,
              {
                $subtract: [
                  penaltyPaise,
                  { $add: [paidPenaltyPaise, waivedPenaltyPaise] },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  return [{ $set: { ...set, ...extra } }];
}

export async function syncBillMirror(
  societyId: string,
  billId: string,
  session: ClientSession,
  at: Date = new Date()
): Promise<void> {
  const bill = (await Bill.findOne({ _id: billId, societyId })
    .select("outstandingPaise dueDate status")
    .lean()
    .session(session)) as
    | {
        outstandingPaise?: number;
        dueDate?: Date;
        status?: string;
      }
    | null;

  if (!bill) {
    return;
  }

  const outstandingPaise = Number(bill.outstandingPaise ?? 0);
  const overdue =
    bill.dueDate instanceof Date && bill.dueDate.getTime() < at.getTime();
  const status =
    outstandingPaise === 0
      ? "paid"
      : overdue
        ? "overdue"
        : "pending";

  await Maintenance.updateOne(
    { societyId, billId },
    {
      $set: {
        pendingAmount: paiseToRupees(outstandingPaise),
        status,
        ...(outstandingPaise === 0
          ? { paidAt: at }
          : { paidAt: null }),
      },
    },
    { session }
  );
}
