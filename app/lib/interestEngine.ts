import { createHash } from "node:crypto";

import {
  calculateSimpleInterest,
  calculationReference,
  dayFromIso,
  FORMULA_VERSION,
  isDayCountConvention,
  isRoundingPolicy,
  type DayCountConvention,
  type InterestCalculation,
  type InterestConfigSnapshot,
  type PrincipalReduction,
  type RoundingPolicy,
  zeroInterestCalculation,
} from "./interestMath.ts";

export type InterestRole =
  | "owner"
  | "admin"
  | "chairman"
  | "secretary"
  | "treasurer"
  | "accountant"
  | "internal_auditor"
  | "external_auditor"
  | "watchman"
  | "resident";

export type BillSnapshot = {
  id: string;
  societyId: string;
  userId: string;
  principalPaise: number;
  paidPrincipalPaise: number;
  outstandingPrincipalPaise: number;
  interestPaise: number;
  paidInterestPaise: number;
  waivedInterestPaise: number;
  dueDate: string;
  issueDate: string;
  billingPeriod?: string;
  status: string;
  paymentStatus: string;
};

export type ConfigSnapshot = InterestConfigSnapshot & {
  id: string;
  societyId: string;
};

export type AllocationSnapshot = {
  id: string;
  billId: string;
  paymentId: string;
  userId: string;
  societyId: string;
  principalPaise: number;
  interestPaise: number;
  penaltyPaise: number;
  totalPaise: number;
  allocationDate: string;
  reversedAt: Date | null;
  reversalReference: string;
};

export type PaymentSnapshot = {
  id: string;
  societyId: string;
  maintenanceId: string | null;
  billId: string | null;
  amountPaise: number;
  status: string;
  reversedAt: Date | null;
  reversalReference: string;
};

export type CalculationSnapshot = {
  id: string;
  societyId: string;
  billId: string;
  userId: string;
  calculationReference: string;
  idempotencyKey: string;
  status: "active" | "superseded";
  periodStart: string | null;
  periodEnd: string;
  asOfDate: string;
  openingPrincipalPaise: number;
  principalReductionPaise: number;
  closingPrincipalPaise: number;
  annualRateBasisPoints: number | string;
  dayCountConvention: string;
  roundingPolicy: string;
  configVersions: number[];
  configSnapshots: InterestConfigSnapshot[];
  principalReductions: PrincipalReduction[];
  segments: InterestCalculation["segments"];
  days: number;
  interestPaise: number;
  formulaVersion: string;
  supersedesId: string | null;
  supersededById: string | null;
  actorId: string;
  reason: string;
  requestId: string;
  calculationTimestamp: Date;
  createdAt: Date;
};

export type WaiverSnapshot = {
  id: string;
  societyId: string;
  billId: string;
  userId: string;
  calculationId: string | null;
  amountPaise: number;
  reason: string;
  waiverReference: string;
  actorId: string;
  requestId: string;
  createdAt: Date;
};

export type NewConfig = {
  societyId: string;
  version: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  annualRateBasisPoints: number;
  gracePeriodDays: number;
  dayCountConvention: DayCountConvention;
  roundingPolicy: RoundingPolicy;
  description: string;
  createdBy: string;
};

export type NewCalculation = Omit<
  CalculationSnapshot,
  "id" | "createdAt"
>;

export type NewWaiver = Omit<WaiverSnapshot, "id" | "createdAt">;

export type ReversalMark = {
  reversedAt: Date;
  reason: string;
  actorId: string;
  reversalReference: string;
};

export type AuditEvent = {
  societyId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  requestId?: string;
};

export type InterestRepository = {
  transaction<T>(work: (tx: InterestRepository) => Promise<T>): Promise<T>;
  findSociety(societyId: string): Promise<{ id: string } | null>;
  findBill(societyId: string, billId: string): Promise<BillSnapshot | null>;
  findConfigs(societyId: string): Promise<ConfigSnapshot[]>;
  insertConfig(config: NewConfig): Promise<ConfigSnapshot | null>;
  closeConfigVersion(
    societyId: string,
    version: number,
    effectiveTo: string
  ): Promise<ConfigSnapshot | null>;
  findAllocations(
    societyId: string,
    billId: string,
    asOfDate: string
  ): Promise<AllocationSnapshot[]>;
  findAllocation(
    societyId: string,
    allocationId: string
  ): Promise<AllocationSnapshot | null>;
  findPayment(
    societyId: string,
    paymentId: string
  ): Promise<PaymentSnapshot | null>;
  findCalculations(
    societyId: string,
    billId: string
  ): Promise<CalculationSnapshot[]>;
  findCalculation(
    societyId: string,
    billId: string,
    calculationId: string
  ): Promise<CalculationSnapshot | null>;
  insertCalculation(
    calculation: NewCalculation
  ): Promise<CalculationSnapshot | null>;
  markCalculationsSuperseded(
    ids: string[],
    supersededById: string,
    at: Date
  ): Promise<void>;
  applyInterestDelta(
    societyId: string,
    billId: string,
    deltaPaise: number,
    expectedInterestPaise: number,
    committedFloorPaise: number
  ): Promise<BillSnapshot | null>;
  findWaivers(societyId: string, billId: string): Promise<WaiverSnapshot[]>;
  insertWaiver(waiver: NewWaiver): Promise<WaiverSnapshot | null>;
  applyWaiverDelta(
    societyId: string,
    billId: string,
    amountPaise: number,
    expectedInterestPaise: number
  ): Promise<BillSnapshot | null>;
  markAllocationReversed(
    societyId: string,
    allocationId: string,
    mark: ReversalMark
  ): Promise<boolean>;
  markPaymentReversed(
    societyId: string,
    paymentId: string,
    mark: ReversalMark
  ): Promise<boolean>;
  restoreBillBalances(
    societyId: string,
    billId: string,
    input: {
      principalPaise: number;
      interestPaise: number;
      penaltyPaise: number;
      expectedPaidPrincipalPaise: number;
      expectedPaidInterestPaise: number;
      expectedPaidPenaltyPaise: number;
    }
  ): Promise<BillSnapshot | null>;
  restoreMaintenanceBalance(
    societyId: string,
    maintenanceId: string,
    totalPaise: number
  ): Promise<void>;
  appendAudit(event: AuditEvent): Promise<void>;
};

export type InterestEngineDeps = {
  repository: InterestRepository;
  now: () => Date;
  isPeriodLocked?: (societyId: string, billingPeriod: string) => Promise<boolean>;
};

export type EngineResult<T> =
  | { ok: true; status: 200 | 201; data: T }
  | { ok: false; status: 400 | 403 | 404 | 409 | 500; message: string };

export type PreviewInput = {
  societyId: string;
  billId: string;
  actorId: string;
  actorRole: InterestRole;
  asOfDate: string;
};

export type CalculateInput = PreviewInput & {
  reason?: string;
  recalculate?: boolean;
  idempotencyKey?: string;
  requestId?: string;
};

export type WaiveInput = {
  societyId: string;
  billId: string;
  actorId: string;
  actorRole: InterestRole;
  amountPaise: number;
  reason: string;
  calculationId?: string | null;
  idempotencyKey?: string;
  requestId?: string;
};

export type ReverseInput = {
  societyId: string;
  allocationId: string;
  actorId: string;
  actorRole: InterestRole;
  reason: string;
  requestId?: string;
};

type FailureResult = {
  ok: false;
  status: 400 | 403 | 404 | 409 | 500;
  message: string;
};

function failure(
  status: 400 | 403 | 404 | 409 | 500,
  message: string
): FailureResult {
  return { ok: false, status, message };
}

function fail<T>(
  status: 400 | 403 | 404 | 409 | 500,
  message: string
): EngineResult<T> {
  return failure(status, message);
}

function isAdmin(role: InterestRole): boolean {
  return role === "owner" || role === "admin";
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function isValidDate(value: string): boolean {
  try {
    dayFromIso(value);

    return true;
  } catch {
    return false;
  }
}

async function defaultIsPeriodLocked(_societyId: string, _billingPeriod: string): Promise<boolean> {
  return false;
}

export function createInterestEngine(deps: InterestEngineDeps) {
  const { repository, now } = deps;
  const isPeriodLocked = deps.isPeriodLocked ?? defaultIsPeriodLocked;

  type BillLoad = { ok: true; bill: BillSnapshot } | FailureResult;

  async function loadBill(
    societyId: string,
    billId: string,
    actorId: string,
    actorRole: InterestRole
  ): Promise<BillLoad> {
    if (!(await repository.findSociety(societyId))) {
      return failure(404, "Society not found.");
    }

    const bill = await repository.findBill(societyId, billId);

    if (!bill) {
      return failure(404, "Bill not found.");
    }

    if (!isAdmin(actorRole) && bill.userId !== actorId) {
      return failure(403, "You can only access interest for your own bills.");
    }

    if (bill.status === "cancelled" || bill.status === "draft") {
      return failure(409, "This bill is not eligible for interest.");
    }

    return { ok: true, bill };
  }

  async function buildCalculation(
    source: InterestRepository,
    bill: BillSnapshot,
    societyId: string,
    asOfDate: string
  ): Promise<{
    calculation: InterestCalculation;
    configs: ConfigSnapshot[];
    reductions: PrincipalReduction[];
  }> {
    if (bill.status === "paid") {
      return {
        calculation: zeroInterestCalculation(bill.principalPaise, asOfDate),
        configs: [],
        reductions: [],
      };
    }

    const configs = await source.findConfigs(societyId);

    if (configs.some((config) => !isValidDate(config.effectiveFrom))) {
      throw new RangeError("Invalid configuration effective date.");
    }

    const allocations = await source.findAllocations(
      societyId,
      bill.id,
      asOfDate
    );
    const reductions: PrincipalReduction[] = allocations
      .filter(
        (allocation) =>
          allocation.reversedAt === null &&
          !allocation.reversalReference &&
          allocation.principalPaise > 0
      )
      .map((allocation) => ({
        allocationId: allocation.id,
        effectiveDate: allocation.allocationDate,
        principalPaise: allocation.principalPaise,
      }));

    const calculation = calculateSimpleInterest({
      principalPaise: bill.principalPaise,
      dueDate: bill.dueDate,
      asOfDate,
      configs,
      reductions,
    });

    return { calculation, configs, reductions };
  }

  return {
    async createConfig(input: {
      societyId: string;
      actorId: string;
      actorRole: InterestRole;
      effectiveFrom: string;
      effectiveTo?: string | null;
      annualRateBasisPoints: number;
      gracePeriodDays: number;
      dayCountConvention: DayCountConvention;
      roundingPolicy: RoundingPolicy;
      description?: string;
      reason: string;
      requestId?: string;
    }): Promise<EngineResult<ConfigSnapshot>> {
      if (!isAdmin(input.actorRole)) {
        return fail(403, "Society admin access required.");
      }

      if (!isValidDate(input.effectiveFrom)) {
        return fail(400, "Invalid effective date.");
      }

      if (
        input.effectiveTo !== undefined &&
        input.effectiveTo !== null &&
        !isValidDate(input.effectiveTo)
      ) {
        return fail(400, "Invalid effective end date.");
      }

      if (
        !Number.isSafeInteger(input.annualRateBasisPoints) ||
        input.annualRateBasisPoints < 0 ||
        input.annualRateBasisPoints > 10_000
      ) {
        return fail(400, "Invalid annual interest rate.");
      }

      if (
        !Number.isSafeInteger(input.gracePeriodDays) ||
        input.gracePeriodDays < 0 ||
        !isDayCountConvention(input.dayCountConvention) ||
        !isRoundingPolicy(input.roundingPolicy)
      ) {
        return fail(400, "Invalid interest configuration.");
      }

      if (input.reason.trim().length < 3) {
        return fail(400, "A reason is required for configuration changes.");
      }

      const effectiveTo = input.effectiveTo ?? null;

      if (
        effectiveTo &&
        dayFromIso(effectiveTo) <= dayFromIso(input.effectiveFrom)
      ) {
        return fail(400, "Effective end date must follow the start date.");
      }

      return repository.transaction(async (tx) => {
        const configs = await tx.findConfigs(input.societyId);
        const sorted = [...configs].sort((left, right) =>
          left.effectiveFrom.localeCompare(right.effectiveFrom)
        );
        const latest = sorted[sorted.length - 1] ?? null;

        if (latest) {
          if (
            dayFromIso(input.effectiveFrom) <= dayFromIso(latest.effectiveFrom)
          ) {
            return fail(
              409,
              "New versions must take effect after the latest configuration."
            );
          }

          if (
            latest.effectiveTo !== null &&
            latest.effectiveTo !== input.effectiveFrom
          ) {
            return fail(
              409,
              "New version must start exactly where the previous version ended."
            );
          }
        }

        const version = configs.reduce(
          (maximum, config) => Math.max(maximum, config.version),
          0
        ) + 1;
        const config: NewConfig = {
          societyId: input.societyId,
          version,
          effectiveFrom: input.effectiveFrom,
          effectiveTo,
          annualRateBasisPoints: input.annualRateBasisPoints,
          gracePeriodDays: input.gracePeriodDays,
          dayCountConvention: input.dayCountConvention,
          roundingPolicy: input.roundingPolicy,
          description: input.description?.trim() ?? "",
          createdBy: input.actorId,
        };
        const created = await tx.insertConfig(config);

        if (!created) {
          return fail(409, "An interest configuration already exists.");
        }

        let closed: ConfigSnapshot | null = null;

        if (latest && latest.effectiveTo === null && !effectiveTo) {
          closed = await tx.closeConfigVersion(
            input.societyId,
            latest.version,
            input.effectiveFrom
          );
        }

        await tx.appendAudit({
          societyId: input.societyId,
          actorId: input.actorId,
          action: "interest.config_created",
          entityType: "InterestConfig",
          entityId: created.id,
          before: closed
            ? { version: closed.version, effectiveTo: null }
            : null,
          after: created,
          reason: input.reason,
          requestId: input.requestId,
        });

        return { ok: true as const, status: 201 as const, data: created };
      });
    },

    async listConfigs(input: {
      societyId: string;
      actorId: string;
    }): Promise<EngineResult<ConfigSnapshot[]>> {
      const configs = await repository.findConfigs(input.societyId);

      return {
        ok: true,
        status: 200,
        data: [...configs].sort((left, right) =>
          left.effectiveFrom.localeCompare(right.effectiveFrom)
        ),
      };
    },

    async preview(input: PreviewInput): Promise<
      EngineResult<{
        eligible: boolean;
        reason: string;
        bill: BillSnapshot;
        calculation: InterestCalculation;
        alreadyPostedPaise: number;
        incrementalPaise: number;
        interestDuePaise: number;
        totalDuePaise: number;
      }>
    > {
      if (!isValidDate(input.asOfDate)) {
        return fail(400, "Invalid as-of date.");
      }

      const loaded = await loadBill(
        input.societyId,
        input.billId,
        input.actorId,
        input.actorRole
      );

      if (!loaded.ok) {
        return loaded;
      }

      const bill = loaded.bill;
      const interestDuePaise = Math.max(
        0,
        bill.interestPaise - bill.paidInterestPaise - bill.waivedInterestPaise
      );
      const eligible =
        bill.outstandingPrincipalPaise > 0 || interestDuePaise > 0;

      try {
        const { calculation } = await buildCalculation(
          repository,
          bill,
          input.societyId,
          input.asOfDate
        );

        return {
          ok: true,
          status: 200,
          data: {
            eligible,
            reason: eligible
              ? ""
              : "This bill has no outstanding principal or interest.",
            bill,
            calculation,
            alreadyPostedPaise: bill.interestPaise,
            incrementalPaise: Math.max(
              0,
              calculation.interestPaise - bill.interestPaise
            ),
            interestDuePaise,
            totalDuePaise: bill.outstandingPrincipalPaise + interestDuePaise,
          },
        };
      } catch (error) {
        return fail(
          409,
          error instanceof Error
            ? error.message
            : "Interest could not be calculated."
        );
      }
    },

    async calculate(input: CalculateInput): Promise<
      EngineResult<{
        calculation: CalculationSnapshot;
        replayed: boolean;
        bill: BillSnapshot;
      }>
    > {
      if (!isAdmin(input.actorRole)) {
        return fail(403, "Society admin access required.");
      }

      if (!isValidDate(input.asOfDate)) {
        return fail(400, "Invalid as-of date.");
      }

      if (
        input.recalculate &&
        (input.reason?.trim().length ?? 0) < 3
      ) {
        return fail(400, "A reason is required for recalculation.");
      }

      const loaded = await loadBill(
        input.societyId,
        input.billId,
        input.actorId,
        input.actorRole
      );

      if (!loaded.ok) {
        return loaded;
      }

      if (loaded.bill.billingPeriod) {
        const periodLocked = await isPeriodLocked(input.societyId, loaded.bill.billingPeriod);
        if (periodLocked) {
          return fail(409, "This financial period is locked. Contact platform administrator.");
        }
      }

      if (loaded.bill.status === "paid") {
        return fail(409, "Fully paid bills are not eligible for interest calculation.");
      }

      return repository.transaction(async (tx) => {
        const bill = await tx.findBill(input.societyId, input.billId);

        if (!bill) {
          return fail(404, "Bill not found.");
        }

        if (bill.status === "paid" || bill.status === "cancelled") {
          return fail(409, "This bill is not eligible for interest calculation.");
        }

        let built: Awaited<ReturnType<typeof buildCalculation>>;

        try {
          built = await buildCalculation(tx, bill, input.societyId, input.asOfDate);
        } catch (error) {
          return fail(
            409,
            error instanceof Error
              ? error.message
              : "Interest could not be calculated."
          );
        }

        const { calculation, configs, reductions } = built;
        const reference = calculationReference({
          formulaVersion: calculation.formulaVersion,
          societyId: input.societyId,
          billId: input.billId,
          dueDate: bill.dueDate,
          asOfDate: input.asOfDate,
          principalPaise: bill.principalPaise,
          configs,
          reductions,
          interestPaise: calculation.interestPaise,
        });

        const active = (await tx.findCalculations(input.societyId, input.billId))
          .filter((row) => row.status === "active")
          .sort((left, right) =>
            left.asOfDate.localeCompare(right.asOfDate)
          );
        const same = active.find(
          (row) => row.calculationReference === reference
        );

        if (same) {
          const current = (await tx.findBill(input.societyId, input.billId)) ?? bill;

          return {
            ok: true as const,
            status: 200 as const,
            data: {
              calculation: same,
              replayed: true,
              bill: current,
            },
          };
        }

        if (active.length > 1) {
          return fail(
            409,
            "This bill has conflicting active calculations. Resolve them before recalculating."
          );
        }

        if (active.length > 0 && !input.recalculate) {
          return fail(
            409,
            "Interest already exists for this bill. Use recalculation with a reason to supersede it."
          );
        }

        const timestamp = now();
        const previousInterestPaise = active.reduce(
          (total, row) => total + row.interestPaise,
          0
        );
        const deltaPaise = calculation.interestPaise - previousInterestPaise;
        const committedPaise = bill.paidInterestPaise + bill.waivedInterestPaise;

        if (bill.interestPaise + deltaPaise < committedPaise) {
          return fail(
            409,
            "Recalculation cannot reduce interest below amounts already paid or waived."
          );
        }

        const created = await tx.insertCalculation({
          societyId: input.societyId,
          billId: input.billId,
          userId: bill.userId,
          calculationReference: reference,
          idempotencyKey: input.idempotencyKey ?? "",
          status: "active",
          periodStart: calculation.periodStart,
          periodEnd: calculation.periodEnd,
          asOfDate: input.asOfDate,
          openingPrincipalPaise: calculation.openingPrincipalPaise,
          principalReductionPaise: calculation.totalPrincipalReductionPaise,
          closingPrincipalPaise: calculation.closingPrincipalPaise,
          annualRateBasisPoints: calculation.annualRateBasisPoints,
          dayCountConvention: calculation.dayCountConvention,
          roundingPolicy: calculation.roundingPolicy,
          configVersions: calculation.configVersions,
          configSnapshots: configs,
          principalReductions: reductions,
          segments: calculation.segments,
          days: calculation.chargedDays,
          interestPaise: calculation.interestPaise,
          formulaVersion: calculation.formulaVersion,
          supersedesId: active.length ? active[0].id : null,
          supersededById: null,
          actorId: input.actorId,
          reason: input.reason?.trim() ?? "",
          requestId: input.requestId ?? "",
          calculationTimestamp: timestamp,
        });

        if (!created) {
          return fail(409, "A duplicate interest calculation was detected.");
        }

        if (active.length > 0) {
          await tx.markCalculationsSuperseded(
            active.map((row) => row.id),
            created.id,
            timestamp
          );
        }

        if (deltaPaise !== 0) {
          const updated = await tx.applyInterestDelta(
            input.societyId,
            input.billId,
            deltaPaise,
            bill.interestPaise,
            committedPaise
          );

          if (!updated) {
            return fail(
              409,
              "The bill balance changed before interest was posted. Retry the calculation."
            );
          }
        }

        await tx.appendAudit({
          societyId: input.societyId,
          actorId: input.actorId,
          action: input.recalculate
            ? "interest.recalculated"
            : "interest.calculated",
          entityType: "InterestCalculation",
          entityId: created.id,
          before: {
            billInterestPaise: bill.interestPaise,
            supersededIds: active.map((row) => row.id),
          },
          after: {
            calculationReference: reference,
            interestPaise: calculation.interestPaise,
            deltaPaise,
            asOfDate: input.asOfDate,
            configVersions: calculation.configVersions,
            formulaVersion: calculation.formulaVersion,
          },
          reason: input.reason ?? "Simple interest calculation.",
          requestId: input.requestId,
        });

        const current = (await tx.findBill(input.societyId, input.billId)) ?? bill;

        return {
          ok: true as const,
          status: 200 as const,
          data: { calculation: created, replayed: false, bill: current },
        };
      });
    },

    async history(input: {
      societyId: string;
      billId?: string;
      actorId: string;
      actorRole: InterestRole;
    }): Promise<
      EngineResult<{
        calculations: CalculationSnapshot[];
        waivers: WaiverSnapshot[];
      }>
    > {
      let billId = input.billId ?? null;

      if (billId) {
        const loaded = await loadBill(
          input.societyId,
          billId,
          input.actorId,
          input.actorRole
        );

        if (!loaded.ok) {
          return loaded;
        }

        billId = loaded.bill.id;
      }

      const societyCalcs = await repository.findCalculations(
        input.societyId,
        billId ?? ""
      );
      const societyWaivers = await repository.findWaivers(
        input.societyId,
        billId ?? ""
      );

      return {
        ok: true,
        status: 200,
        data: {
          calculations: societyCalcs.filter(
            (row) => isAdmin(input.actorRole) || row.userId === input.actorId
          ),
          waivers: societyWaivers.filter(
            (row) => isAdmin(input.actorRole) || row.userId === input.actorId
          ),
        },
      };
    },

    async waive(input: WaiveInput): Promise<
      EngineResult<{ waiver: WaiverSnapshot; bill: BillSnapshot }>
    > {
      if (!isAdmin(input.actorRole)) {
        return fail(403, "Society admin access required.");
      }

      if (
        !Number.isSafeInteger(input.amountPaise) ||
        input.amountPaise <= 0
      ) {
        return fail(400, "Invalid waiver amount.");
      }

      if (input.reason.trim().length < 3) {
        return fail(400, "A reason is required for an interest waiver.");
      }

      const loaded = await loadBill(
        input.societyId,
        input.billId,
        input.actorId,
        input.actorRole
      );

      if (!loaded.ok) {
        return loaded;
      }

      if (loaded.bill.billingPeriod) {
        const periodLocked = await isPeriodLocked(input.societyId, loaded.bill.billingPeriod);
        if (periodLocked) {
          return fail(409, "This financial period is locked. Contact platform administrator.");
        }
      }

      const bill = loaded.bill;
      const interestDuePaise = Math.max(
        0,
        bill.interestPaise - bill.paidInterestPaise - bill.waivedInterestPaise
      );

      if (input.amountPaise > interestDuePaise) {
        return fail(409, "Waiver exceeds the unpaid interest on this bill.");
      }

      const waiverReference = sha256(
        [
          FORMULA_VERSION,
          input.societyId,
          input.billId,
          input.calculationId ?? "",
          input.actorId,
          input.amountPaise,
          input.reason.trim(),
        ].join("|")
      );

      return repository.transaction(async (tx) => {
        const currentBill =
          (await tx.findBill(input.societyId, input.billId)) ?? bill;
        const currentDuePaise = Math.max(
          0,
          currentBill.interestPaise -
            currentBill.paidInterestPaise -
            currentBill.waivedInterestPaise
        );

        if (input.amountPaise > currentDuePaise) {
          return fail(409, "Waiver exceeds the unpaid interest on this bill.");
        }

        if (
          input.calculationId &&
          !(await tx.findCalculation(
            input.societyId,
            input.billId,
            input.calculationId
          ))
        ) {
          return fail(
            400,
            "The calculation reference does not belong to this bill and society."
          );
        }

        const existing = (await tx.findWaivers(input.societyId, input.billId))
          .filter((row) => row.waiverReference === waiverReference)
          .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0];

        if (existing) {
          const replayBill =
            (await tx.findBill(input.societyId, input.billId)) ?? currentBill;

          return {
            ok: true as const,
            status: 200 as const,
            data: { waiver: existing, bill: replayBill },
          };
        }

        const created = await tx.insertWaiver({
          societyId: input.societyId,
          billId: input.billId,
          userId: bill.userId,
          calculationId: input.calculationId ?? null,
          amountPaise: input.amountPaise,
          reason: input.reason.trim(),
          waiverReference,
          actorId: input.actorId,
          requestId: input.requestId ?? "",
        });

        if (!created) {
          return fail(409, "A duplicate interest waiver was detected.");
        }

        const updated = await tx.applyWaiverDelta(
          input.societyId,
          input.billId,
          input.amountPaise,
          currentBill.interestPaise
        );

        if (!updated) {
          return fail(409, "The bill interest changed before the waiver was posted.");
        }

        await tx.appendAudit({
          societyId: input.societyId,
          actorId: input.actorId,
          action: "interest.waived",
          entityType: "InterestWaiver",
          entityId: created.id,
          before: {
            waivedInterestPaise: currentBill.waivedInterestPaise,
            interestDuePaise: currentDuePaise,
          },
          after: {
            waivedInterestPaise: updated.waivedInterestPaise,
            amountPaise: input.amountPaise,
          },
          reason: input.reason,
          requestId: input.requestId,
        });

        return {
          ok: true as const,
          status: 200 as const,
          data: { waiver: created, bill: updated },
        };
      });
    },

    async reversePayment(input: ReverseInput): Promise<
      EngineResult<{
        allocationId: string;
        paymentId: string;
        principalPaise: number;
        interestPaise: number;
      }>
    > {
      if (!isAdmin(input.actorRole)) {
        return fail(403, "Society admin access required.");
      }

      if (input.reason.trim().length < 3) {
        return fail(400, "A reason is required to reverse a payment.");
      }

      return repository.transaction(async (tx) => {
        const allocation = await tx.findAllocation(
          input.societyId,
          input.allocationId
        );

        const allocationReversed =
          Boolean(allocation?.reversedAt) ||
          Boolean(allocation?.reversalReference);

        if (!allocation || allocationReversed) {
          return fail(409, "Payment allocation not found or already reversed.");
        }

        const payment = await tx.findPayment(
          input.societyId,
          allocation.paymentId
        );

        const paymentReversed =
          Boolean(payment?.reversedAt) ||
          Boolean(payment?.reversalReference) ||
          payment?.status === "reversed";

        if (!payment || paymentReversed || payment.status !== "success") {
          return fail(409, "The linked payment cannot be reversed.");
        }

        const reversalReference = sha256(
          [
            input.societyId,
            allocation.id,
            input.actorId,
            input.requestId ?? "",
            input.reason.trim(),
          ].join("|")
        );
        const mark: ReversalMark = {
          reversedAt: now(),
          reason: input.reason.trim(),
          actorId: input.actorId,
          reversalReference,
        };

        if (!(await tx.markAllocationReversed(input.societyId, allocation.id, mark))) {
          return fail(409, "This allocation was already reversed.");
        }

        if (!(await tx.markPaymentReversed(input.societyId, payment.id, mark))) {
          return fail(409, "This payment was already reversed.");
        }

        const bill = await tx.findBill(input.societyId, allocation.billId ?? "");

        if (bill) {
          if ((bill as any).billingPeriod) {
            const periodLocked = await isPeriodLocked(input.societyId, (bill as any).billingPeriod);
            if (periodLocked) {
              return fail(409, "This financial period is locked. Contact platform administrator.");
            }
          }
          const restored = await tx.restoreBillBalances(input.societyId, bill.id, {
            principalPaise: allocation.principalPaise,
            interestPaise: allocation.interestPaise,
            penaltyPaise: allocation.penaltyPaise ?? 0,
            expectedPaidPrincipalPaise: bill.paidPrincipalPaise,
            expectedPaidInterestPaise: bill.paidInterestPaise,
            expectedPaidPenaltyPaise: (bill as any).paidPenaltyPaise ?? 0,
          });

          if (!restored) {
            return fail(409, "The bill balance changed before reversal.");
          }
        }

        if (payment.maintenanceId && !allocation.billId) {
          await tx.restoreMaintenanceBalance(
            input.societyId,
            payment.maintenanceId,
            allocation.totalPaise
          );
        }

        await tx.appendAudit({
          societyId: input.societyId,
          actorId: input.actorId,
          action: "payment.reversed",
          entityType: "PaymentAllocation",
          entityId: allocation.id,
          before: {
            principalPaise: allocation.principalPaise,
            interestPaise: allocation.interestPaise,
            reversedAt: null,
          },
          after: {
            paymentId: payment.id,
            principalPaise: allocation.principalPaise,
            interestPaise: allocation.interestPaise,
            reversalReference,
          },
          reason: input.reason,
          requestId: input.requestId,
        });

        return {
          ok: true as const,
          status: 200 as const,
          data: {
            allocationId: allocation.id,
            paymentId: payment.id,
            principalPaise: allocation.principalPaise,
            interestPaise: allocation.interestPaise,
            penaltyPaise: allocation.penaltyPaise ?? 0,
          },
        };
      });
    },
  };
}

export type InterestEngine = ReturnType<typeof createInterestEngine>;
