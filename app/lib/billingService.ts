import { randomBytes } from "node:crypto";

import type { ClientSession } from "mongoose";

import { financialYearForPeriod, isValidBillingPeriod } from "@/app/lib/billingRules";
import { writeAuditLog } from "@/app/lib/audit";
import { runInTransaction } from "@/app/lib/dbTransaction";
import { paiseToRupees } from "@/app/lib/money";
import { isPeriodLocked } from "@/app/lib/financialPeriodLocking";
import Membership, {
  type MembershipRole,
  type MembershipStatus,
} from "@/app/models/Membership";
import Bill from "@/app/models/Bill";
import Maintenance from "@/app/models/Maintenance";

type EligibleMember = {
  userId: string;
  membershipId: string;
  name: string;
  email: string;
  flat: string;
  role: MembershipRole;
};

type SkippedMember = {
  userId?: string;
  membershipId?: string;
  name?: string;
  reason: string;
};

type MembershipRow = {
  _id: unknown;
  userId:
    | { _id: unknown; name: string; email: string }
    | string
    | null;
  role: MembershipRole;
  status: MembershipStatus;
  flat?: string;
};

export type GenerateBillsInput = {
  societyId: string;
  societySlug: string;
  billingPeriod: string;
  amountPaise: number;
  dueDate: Date;
  creatorId: string;
  userIds?: string[];
  preview?: boolean;
  requestId?: string;
};

export type GeneratedBill = ReturnType<typeof serializeBill>;

export type GenerateBillsResult = {
  ok: true;
  preview: boolean;
  billingPeriod: string;
  eligible: EligibleMember[];
  created: GeneratedBill[];
  skipped: SkippedMember[];
  totalAmountPaise: number;
  replayed?: boolean;
};

function buildBillNumber(slug: string, billingPeriod: string): string {
  const prefix = slug
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12) || "SOCIETY";
  const suffix = randomBytes(4).toString("hex").toUpperCase();

  return `BILL-${prefix}-${billingPeriod.replace("-", "")}-${suffix}`;
}

function readString(value: unknown, fallback = ""): string {
  if (typeof value === "string") {
    return value;
  }

  if (value && typeof value === "object" && "_id" in value) {
    return String((value as { _id: unknown })._id);
  }

  return fallback;
}

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      (error as { code?: number }).code === 11000
  );
}

async function duplicateReason(
  input: GenerateBillsInput,
  member: EligibleMember,
  session: ClientSession | null
): Promise<string | null> {
  const billQuery = Bill.exists({
    societyId: input.societyId,
    userId: member.userId,
    billingPeriod: input.billingPeriod,
  });
  const duplicateBill = session
    ? await billQuery.session(session)
    : await billQuery;

  if (duplicateBill) {
    return "A bill already exists for this billing period.";
  }

  const periodStart = new Date(`${input.billingPeriod}-01T00:00:00.000Z`);
  const periodEnd = new Date(periodStart);

  periodEnd.setUTCMonth(periodStart.getUTCMonth() + 1);

  const maintenanceQuery = Maintenance.exists({
    societyId: input.societyId,
    userId: member.userId,
    dueDate: { $gte: periodStart, $lt: periodEnd },
  });
  const legacyMaintenance = session
    ? await maintenanceQuery.session(session)
    : await maintenanceQuery;

  if (legacyMaintenance) {
    return "A maintenance record already exists for this due date.";
  }

  return null;
}

export function serializeBill(bill: unknown): Record<string, unknown> {
  const row = bill as Record<string, unknown>;
  const id = String(row._id ?? "");
  const number = (value: unknown): number =>
    typeof value === "number" ? value : Number(value ?? 0);
  const principalPaise = number(row.principalPaise);
  const interestPaise = number(row.interestPaise);
  const paidInterestPaise = number(row.paidInterestPaise);
  const waivedInterestPaise = number(row.waivedInterestPaise);
  const penaltyPaise = number(row.penaltyPaise);
  const paidPenaltyPaise = number(row.paidPenaltyPaise);
  const waivedPenaltyPaise = number(row.waivedPenaltyPaise);
  const interestDuePaise = Math.max(
    0,
    interestPaise - paidInterestPaise - waivedInterestPaise
  );
  const penaltyDuePaise = Math.max(
    0,
    penaltyPaise - paidPenaltyPaise - waivedPenaltyPaise
  );
  const outstandingPaise =
    number(row.outstandingPrincipalPaise) + interestDuePaise + penaltyDuePaise;
  const totalPayablePaise = principalPaise + interestPaise + penaltyPaise;

  return {
    _id: id,
    id,
    billNumber: String(row.billNumber ?? ""),
    societyId: readString(row.societyId),
    userId: readString(row.userId),
    membershipId: readString(row.membershipId),
    flat: String(row.flat ?? ""),
    billingPeriod: String(row.billingPeriod ?? ""),
    financialYear: String(row.financialYear ?? ""),
    issueDate: row.issueDate ?? null,
    dueDate: row.dueDate ?? null,
    principalPaise,
    paidPrincipalPaise: number(row.paidPrincipalPaise),
    outstandingPrincipalPaise: number(row.outstandingPrincipalPaise),
    interestPaise,
    paidInterestPaise,
    waivedInterestPaise,
    interestDuePaise,
    penaltyPaise,
    paidPenaltyPaise,
    waivedPenaltyPaise,
    penaltyDuePaise,
    outstandingPaise,
    totalPayablePaise,
    principal: paiseToRupees(principalPaise),
    outstandingPrincipal: paiseToRupees(number(row.outstandingPrincipalPaise)),
    totalPayable: paiseToRupees(totalPayablePaise),
    status: String(row.status ?? "issued"),
    paymentStatus: String(row.paymentStatus ?? "unpaid"),
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null,
  };
}

export async function generateBills(
  input: GenerateBillsInput
): Promise<GenerateBillsResult> {
  if (!isValidBillingPeriod(input.billingPeriod)) {
    throw new RangeError("Invalid billing period.");
  }

  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new RangeError("Invalid amount.");
  }

  if (Number.isNaN(input.dueDate.getTime())) {
    throw new RangeError("Invalid due date.");
  }

  const locked = await isPeriodLocked(input.societyId, input.billingPeriod);
  if (locked) {
    throw new RangeError("This billing period is locked. Contact platform administrator for modifications.");
  }

  const membershipFilter: Record<string, unknown> = {
    societyId: input.societyId,
    status: "active",
  };

  if (input.userIds?.length) {
    membershipFilter.userId = { $in: input.userIds };
  }

  const membershipRows = (await Membership.find(membershipFilter)
    .populate("userId", "name email")
    .lean()) as unknown as MembershipRow[];

  const eligible: EligibleMember[] = [];
  const skipped: SkippedMember[] = [];

  for (const membership of membershipRows) {
    const user = membership.userId;

    if (!user || typeof user === "string") {
      skipped.push({
        membershipId: String(membership._id),
        reason: "Member account not found.",
      });
      continue;
    }

    eligible.push({
      userId: String(user._id),
      membershipId: String(membership._id),
      name: user.name,
      email: user.email,
      flat: membership.flat ?? "",
      role: membership.role,
    });
  }

  const foundUserIds = new Set(eligible.map((member) => member.userId));

  for (const userId of input.userIds ?? []) {
    if (!foundUserIds.has(userId)) {
      skipped.push({ userId, reason: "Not an active member of this society." });
    }
  }

  if (input.preview) {
    const previewEligible: EligibleMember[] = [];

    return runInTransaction(async (session) => {
      for (const member of eligible) {
        const reason = await duplicateReason(input, member, session);

        if (reason) {
          skipped.push({
            userId: member.userId,
            name: member.name,
            reason,
          });
          continue;
        }

        previewEligible.push(member);
      }

      return {
        ok: true,
        preview: true,
        billingPeriod: input.billingPeriod,
        eligible: previewEligible,
        created: [],
        skipped,
        totalAmountPaise: previewEligible.length * input.amountPaise,
        replayed: false,
      };
    });
  }

  const financialYear = financialYearForPeriod(input.billingPeriod);
  const issueDate = new Date();

  return runInTransaction(async (session) => {
    const created: GeneratedBill[] = [];

    for (const member of eligible) {
      const reason = await duplicateReason(input, member, session);

      if (reason) {
        skipped.push({
          userId: member.userId,
          name: member.name,
          reason,
        });
        continue;
      }

      try {
        const bill = await Bill.create(
          [
            {
              societyId: input.societyId,
              userId: member.userId,
              membershipId: member.membershipId,
              flat: member.flat,
              billNumber: buildBillNumber(
                input.societySlug,
                input.billingPeriod
              ),
              billingPeriod: input.billingPeriod,
              financialYear,
              issueDate,
              dueDate: input.dueDate,
              principalPaise: input.amountPaise,
              paidPrincipalPaise: 0,
              outstandingPrincipalPaise: input.amountPaise,
              interestPaise: 0,
              paidInterestPaise: 0,
              waivedInterestPaise: 0,
              penaltyPaise: 0,
              paidPenaltyPaise: 0,
              waivedPenaltyPaise: 0,
              totalPayablePaise: input.amountPaise,
              outstandingPaise: input.amountPaise,
              status: "issued",
              paymentStatus: "unpaid",
              createdBy: input.creatorId,
              source: input.userIds?.length ? "individual" : "bulk",
              metadata: {},
            },
          ],
          { session }
        );

        await Maintenance.create(
          [
            {
              userId: member.userId,
              societyId: input.societyId,
              billId: bill[0]._id,
              monthlyAmount: paiseToRupees(input.amountPaise),
              pendingAmount: paiseToRupees(input.amountPaise),
              dueDate: input.dueDate,
              status: "pending",
            },
          ],
          { session }
        );

        created.push(serializeBill(bill[0]));
      } catch (error) {
        // A concurrent batch may have won the unique (society, user, period)
        // index between the check and the insert. Treat it as a skip rather
        // than failing the whole batch with a 500.
        if (!isDuplicateKeyError(error)) {
          throw error;
        }

        skipped.push({
          userId: member.userId,
          name: member.name,
          reason: "A bill already exists for this billing period.",
        });
      }
    }

    if (created.length > 0) {
      await writeAuditLog(
        {
          societyId: input.societyId,
          actorId: input.creatorId,
          action: "bill.generated",
          entityType: "BillBatch",
          entityId: input.billingPeriod,
          after: {
            count: created.length,
            totalAmountPaise: created.length * input.amountPaise,
            billingPeriod: input.billingPeriod,
            financialYear,
          },
          requestId: input.requestId,
        },
        session
      );
    }

    return {
      ok: true,
      preview: false,
      billingPeriod: input.billingPeriod,
      eligible,
      created,
      skipped,
      totalAmountPaise: created.length * input.amountPaise,
      replayed: false,
    };
  });
}

export async function listBills(options: {
  societyId: string;
  userId?: string;
  billingPeriod?: string;
  status?: string;
  page: number;
  limit: number;
}): Promise<{
  bills: Record<string, unknown>[];
  total: number;
  page: number;
  limit: number;
}> {
  const filter: Record<string, unknown> = {
    societyId: options.societyId,
  };

  if (options.userId) {
    filter.userId = options.userId;
  }

  if (options.billingPeriod) {
    filter.billingPeriod = options.billingPeriod;
  }

  if (options.status) {
    filter.status = options.status;
  }

  const skip = (options.page - 1) * options.limit;

  const [rows, total] = await Promise.all([
    Bill.find(filter)
      .sort({ dueDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(options.limit)
      .lean(),
    Bill.countDocuments(filter),
  ]);

  return {
    bills: rows.map(serializeBill),
    total,
    page: options.page,
    limit: options.limit,
  };
}

export async function getBill(options: {
  societyId: string;
  billId: string;
  userId?: string;
}): Promise<Record<string, unknown> | null> {
  const filter: Record<string, unknown> = {
    _id: options.billId,
    societyId: options.societyId,
  };

  if (options.userId) {
    filter.userId = options.userId;
  }

  const bill = await Bill.findOne(filter).lean();

  return bill ? serializeBill(bill) : null;
}

export function billDuePaise(bill: Record<string, unknown>): number {
  const principal = Number(bill.principalPaise ?? 0);
  const paidPrincipal = Number(bill.paidPrincipalPaise ?? 0);
  const interest = Number(bill.interestPaise ?? 0);
  const paidInterest = Number(bill.paidInterestPaise ?? 0);
  const waivedInterest = Number(bill.waivedInterestPaise ?? 0);
  const penalty = Number(bill.penaltyPaise ?? 0);
  const paidPenalty = Number(bill.paidPenaltyPaise ?? 0);
  const waivedPenalty = Number(bill.waivedPenaltyPaise ?? 0);
  const interestDue = Math.max(0, interest - paidInterest - waivedInterest);
  const penaltyDue = Math.max(0, penalty - paidPenalty - waivedPenalty);
  return Math.max(0, principal - paidPrincipal) + interestDue + penaltyDue;
}
