import test from "node:test";
import assert from "node:assert/strict";

import {
  createInterestEngine,
  type AllocationSnapshot,
  type AuditEvent,
  type BillSnapshot,
  type CalculationSnapshot,
  type ConfigSnapshot,
  type InterestRepository,
  type NewCalculation,
  type NewConfig,
  type NewWaiver,
  type PaymentSnapshot,
  type ReversalMark,
  type WaiverSnapshot,
} from "../app/lib/interestEngine.ts";
import { paymentDedupeKey } from "../app/lib/paymentDedupe.ts";
import PaymentAllocation from "../app/models/PaymentAllocation.ts";

const SOCIETY_A = "society-a";
const SOCIETY_B = "society-b";
const BILL_A = "bill-a";
const BILL_B = "bill-b";
const USER_A = "user-a";
const ALLOCATION_A = "allocation-a";
const PAYMENT_A = "payment-a";
const MAINTENANCE_A = "maintenance-a";
const FIXED_NOW = new Date("2026-08-01T00:00:00.000Z");

type MaintenanceRow = { id: string; pendingPaise: number; dueDate: Date };

type Seed = {
  bills: BillSnapshot[];
  configs: ConfigSnapshot[];
  allocations: AllocationSnapshot[];
  payments: PaymentSnapshot[];
  maintenance: MaintenanceRow[];
};

function baseBill(overrides: Partial<BillSnapshot> = {}): BillSnapshot {
  return {
    id: BILL_A,
    societyId: SOCIETY_A,
    userId: USER_A,
    principalPaise: 1_000_000,
    paidPrincipalPaise: 400_000,
    outstandingPrincipalPaise: 600_000,
    interestPaise: 0,
    paidInterestPaise: 0,
    waivedInterestPaise: 0,
    dueDate: "2026-01-01",
    issueDate: "2026-01-01",
    billingPeriod: "2026-01",
    status: "issued",
    paymentStatus: "unpaid",
    ...overrides,
  };
}

function baseConfig(overrides: Partial<ConfigSnapshot> = {}): ConfigSnapshot {
  return {
    id: "config-a",
    societyId: SOCIETY_A,
    version: 1,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    annualRateBasisPoints: 1200,
    gracePeriodDays: 0,
    dayCountConvention: "THIRTY_360",
    roundingPolicy: "HALF_UP",
    ...overrides,
  };
}

function baseAllocation(
  overrides: Partial<AllocationSnapshot> = {}
): AllocationSnapshot {
  return {
    id: ALLOCATION_A,
    billId: BILL_A,
    paymentId: PAYMENT_A,
    userId: USER_A,
    societyId: SOCIETY_A,
    principalPaise: 400_000,
    interestPaise: 0,
    penaltyPaise: 0,
    totalPaise: 400_000,
    allocationDate: "2026-04-01",
    reversedAt: null,
    reversalReference: "",
    ...overrides,
  };
}

function basePayment(overrides: Partial<PaymentSnapshot> = {}): PaymentSnapshot {
  return {
    id: PAYMENT_A,
    societyId: SOCIETY_A,
    maintenanceId: MAINTENANCE_A,
    billId: BILL_A,
    amountPaise: 400_000,
    status: "success",
    reversedAt: null,
    reversalReference: "",
    ...overrides,
  };
}

function createMemoryRepository(seed: Seed) {
  const clone = <T>(value: T): T => structuredClone(value);
  const state = {
    bills: clone(seed.bills),
    configs: clone(seed.configs),
    allocations: clone(seed.allocations),
    payments: clone(seed.payments),
    maintenance: clone(seed.maintenance),
    calculations: [] as CalculationSnapshot[],
    waivers: [] as WaiverSnapshot[],
    audits: [] as AuditEvent[],
    counters: { calc: 0, waiver: 0, config: 0 },
  };

  const repository: InterestRepository = {
    async transaction<T>(work: (tx: InterestRepository) => Promise<T>) {
      return work(repository);
    },
    async findSociety(societyId) {
      return [SOCIETY_A, SOCIETY_B].includes(societyId)
        ? { id: societyId }
        : null;
    },
    async findBill(societyId, billId) {
      const bill = state.bills.find(
        (row) => row.id === billId && row.societyId === societyId
      );

      return bill ? clone(bill) : null;
    },
    async findConfigs(societyId) {
      return clone(state.configs.filter((row) => row.societyId === societyId));
    },
    async insertConfig(config: NewConfig) {
      if (
        state.configs.some(
          (row) =>
            row.societyId === config.societyId &&
            (row.version === config.version ||
              row.effectiveFrom === config.effectiveFrom)
        )
      ) {
        return null;
      }

      const created = {
        ...clone(config),
        id: `config-${++state.counters.config}`,
      };

      state.configs.push(created);

      return clone(created);
    },
    async closeConfigVersion(societyId, version, effectiveTo) {
      const config = state.configs.find(
        (row) => row.societyId === societyId && row.version === version
      );

      if (!config) {
        return null;
      }

      config.effectiveTo = effectiveTo;

      return clone(config);
    },
    async findAllocations(societyId, billId, asOfDate) {
      return clone(
        state.allocations.filter(
          (row) =>
            row.societyId === societyId &&
            row.billId === billId &&
            row.allocationDate < asOfDate
        )
      );
    },
    async findAllocation(societyId, allocationId) {
      const row = state.allocations.find(
        (item) => item.id === allocationId && item.societyId === societyId
      );

      return row ? clone(row) : null;
    },
    async findPayment(societyId, paymentId) {
      const row = state.payments.find(
        (item) => item.id === paymentId && item.societyId === societyId
      );

      return row ? clone(row) : null;
    },
    async findCalculations(societyId, billId) {
      return clone(
        state.calculations.filter(
          (row) =>
            row.societyId === societyId && (!billId || row.billId === billId)
        )
      );
    },
    async findCalculation(societyId, billId, calculationId) {
      const row = state.calculations.find(
        (item) =>
          item.id === calculationId &&
          item.societyId === societyId &&
          item.billId === billId
      );

      return row ? clone(row) : null;
    },
    async insertCalculation(calculation: NewCalculation) {
      if (
        state.calculations.some(
          (row) =>
            row.calculationReference === calculation.calculationReference
        )
      ) {
        return null;
      }

      const created: CalculationSnapshot = {
        ...clone(calculation),
        id: `calc-${++state.counters.calc}`,
        createdAt: clone(FIXED_NOW),
      };

      state.calculations.push(created);

      return clone(created);
    },
    async markCalculationsSuperseded(ids, supersededById, at) {
      for (const calculation of state.calculations) {
        if (ids.includes(calculation.id) && calculation.status === "active") {
          calculation.status = "superseded";
          calculation.supersededById = supersededById;
          calculation.calculationTimestamp = at;
        }
      }
    },
    async applyInterestDelta(
      societyId,
      billId,
      deltaPaise,
      expectedInterestPaise,
      committedFloorPaise
    ) {
      const bill = state.bills.find(
        (row) => row.id === billId && row.societyId === societyId
      );

      if (
        !bill ||
        bill.interestPaise !== expectedInterestPaise ||
        bill.interestPaise + deltaPaise < committedFloorPaise
      ) {
        return null;
      }

      bill.interestPaise += deltaPaise;

      return clone(bill);
    },
    async findWaivers(societyId, billId) {
      return clone(
        state.waivers.filter(
          (row) =>
            row.societyId === societyId && (!billId || row.billId === billId)
        )
      );
    },
    async insertWaiver(waiver: NewWaiver) {
      if (
        state.waivers.some(
          (row) => row.waiverReference === waiver.waiverReference
        )
      ) {
        return null;
      }

      const created: WaiverSnapshot = {
        ...clone(waiver),
        id: `waiver-${++state.counters.waiver}`,
        createdAt: clone(FIXED_NOW),
      };

      state.waivers.push(created);

      return clone(created);
    },
    async applyWaiverDelta(
      societyId,
      billId,
      amountPaise,
      expectedInterestPaise
    ) {
      const bill = state.bills.find(
        (row) => row.id === billId && row.societyId === societyId
      );
      const available = bill
        ? bill.interestPaise - bill.paidInterestPaise - bill.waivedInterestPaise
        : 0;

      if (
        !bill ||
        bill.interestPaise !== expectedInterestPaise ||
        available < amountPaise
      ) {
        return null;
      }

      bill.waivedInterestPaise += amountPaise;

      return clone(bill);
    },
    async markAllocationReversed(societyId, allocationId, mark: ReversalMark) {
      const allocation = state.allocations.find(
        (row) => row.id === allocationId && row.societyId === societyId
      );

      if (!allocation || allocation.reversedAt) {
        return false;
      }

      allocation.reversedAt = clone(mark.reversedAt);
      allocation.reversalReference = mark.reversalReference;

      return true;
    },
    async markPaymentReversed(societyId, paymentId, mark: ReversalMark) {
      const payment = state.payments.find(
        (row) => row.id === paymentId && row.societyId === societyId
      );

      if (
        !payment ||
        payment.reversedAt ||
        payment.reversalReference ||
        payment.status === "reversed"
      ) {
        return false;
      }

      payment.reversedAt = clone(mark.reversedAt);
      payment.reversalReference = mark.reversalReference;
      payment.status = "reversed";

      return true;
    },
    async restoreBillBalances(societyId, billId, input) {
      const bill = state.bills.find(
        (row) => row.id === billId && row.societyId === societyId
      );

      if (
        !bill ||
        bill.paidPrincipalPaise !== input.expectedPaidPrincipalPaise ||
        bill.paidInterestPaise !== input.expectedPaidInterestPaise ||
        bill.paidPrincipalPaise < input.principalPaise ||
        bill.paidInterestPaise < input.interestPaise
      ) {
        return null;
      }

      bill.paidPrincipalPaise -= input.principalPaise;
      bill.outstandingPrincipalPaise += input.principalPaise;
      bill.paidInterestPaise -= input.interestPaise;
      const interestDuePaise = Math.max(
        0,
        bill.interestPaise - bill.paidInterestPaise - bill.waivedInterestPaise
      );
      const settled =
        bill.outstandingPrincipalPaise === 0 && interestDuePaise === 0;
      const touched =
        bill.paidPrincipalPaise > 0 || bill.paidInterestPaise > 0;
      bill.status = settled ? "paid" : touched ? "partially_paid" : "issued";
      bill.paymentStatus = settled ? "paid" : touched ? "partial" : "unpaid";

      for (const maintenance of state.maintenance) {
        if (
          (maintenance as { billId?: string }).billId === billId ||
          maintenance.id === MAINTENANCE_A
        ) {
          maintenance.pendingPaise =
            bill.outstandingPrincipalPaise + interestDuePaise;
        }
      }

      return clone(bill);
    },
    async restoreMaintenanceBalance(societyId, maintenanceId, totalPaise) {
      const row = state.maintenance.find(
        (item) => item.id === maintenanceId
      );

      if (row) {
        row.pendingPaise += totalPaise;
      }
    },
    async appendAudit(event) {
      state.audits.push(clone(event));
    },
  };

  return { repository, state };
}

function createEngine(repository: InterestRepository) {
  return createInterestEngine({
    repository,
    now: () => FIXED_NOW,
    isPeriodLocked: async () => false,
  });
}

function seedDefaults() {
  return {
    societies: [],
    bills: [
      baseBill(),
      baseBill({
        id: BILL_B,
        societyId: SOCIETY_B,
        userId: "user-b",
      }),
    ],
    configs: [baseConfig()],
    allocations: [baseAllocation()],
    payments: [basePayment()],
    maintenance: [
      {
        id: MAINTENANCE_A,
        pendingPaise: 600_000,
        dueDate: new Date("2026-01-01T00:00:00.000Z"),
      },
    ],
  };
}

test("preview integrates allocations with historical configuration", async () => {
  const { repository } = createMemoryRepository(seedDefaults());
  const engine = createEngine(repository);

  const preview = await engine.preview({
    societyId: SOCIETY_A,
    billId: BILL_A,
    actorId: USER_A,
    actorRole: "resident",
    asOfDate: "2026-07-01",
  });

  assert.equal(preview.ok, true);
  assert.equal(preview.data.calculation.interestPaise, 48_000);
  assert.equal(preview.data.calculation.segments[1].openingPrincipalPaise, 600_000);
  assert.equal(preview.data.interestDuePaise, 0);
});

test("duplicate calculation requests replay and never double-post interest", async () => {
  const { repository, state } = createMemoryRepository(seedDefaults());
  const engine = createEngine(repository);
  const input = {
    societyId: SOCIETY_A,
    billId: BILL_A,
    actorId: "admin-a",
    actorRole: "admin" as const,
    asOfDate: "2026-07-01",
  };

  const first = await engine.calculate(input);
  const second = await engine.calculate(input);

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(first.data.replayed, false);
  assert.equal(second.data.replayed, true);
  assert.equal(state.calculations.length, 1);
  assert.equal(state.bills[0].interestPaise, 48_000);
  assert.equal(
    state.audits.filter((event) => event.action === "interest.calculated")
      .length,
    1
  );
});

test("a different as-of date requires an audited recalculation", async () => {
  const { repository, state } = createMemoryRepository(seedDefaults());
  const engine = createEngine(repository);
  const base = {
    societyId: SOCIETY_A,
    billId: BILL_A,
    actorId: "admin-a",
    actorRole: "admin" as const,
  };

  await engine.calculate({ ...base, asOfDate: "2026-07-01" });
  const duplicate = await engine.calculate({ ...base, asOfDate: "2026-08-01" });
  const recalculated = await engine.calculate({
    ...base,
    asOfDate: "2026-08-01",
    recalculate: true,
    reason: "Corrected calculation date.",
  });

  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.status, 409);
  assert.equal(recalculated.ok, true);
  assert.equal(recalculated.data.calculation.interestPaise, 54_000);
  assert.equal(state.calculations.filter((row) => row.status === "active").length, 1);
  assert.equal(state.calculations.filter((row) => row.status === "superseded").length, 1);
  assert.equal(state.bills[0].interestPaise, 54_000);
  assert.equal(
    state.audits.some((event) => event.action === "interest.recalculated"),
    true
  );
});

test("reversing a payment restores principal and future interest", async () => {
  const { repository, state } = createMemoryRepository(seedDefaults());
  const engine = createEngine(repository);
  const reversalInput = {
    societyId: SOCIETY_A,
    allocationId: ALLOCATION_A,
    actorId: "admin-a",
    actorRole: "admin" as const,
    reason: "Payment was recorded against the wrong bank reference.",
  };

  const before = await engine.preview({
    societyId: SOCIETY_A,
    billId: BILL_A,
    actorId: USER_A,
    actorRole: "resident",
    asOfDate: "2026-07-01",
  });
  const reversed = await engine.reversePayment(reversalInput);
  const secondReversal = await engine.reversePayment(reversalInput);
  const after = await engine.preview({
    societyId: SOCIETY_A,
    billId: BILL_A,
    actorId: USER_A,
    actorRole: "resident",
    asOfDate: "2026-07-01",
  });

  assert.ok(before.ok);
  assert.ok(after.ok);
  assert.equal(before.data.calculation.interestPaise, 48_000);
  assert.equal(reversed.ok, true);
  assert.equal(secondReversal.ok, false);
  assert.equal(secondReversal.status, 409);
  assert.equal(state.bills[0].paidPrincipalPaise, 0);
  assert.equal(state.bills[0].outstandingPrincipalPaise, 1_000_000);
  assert.equal(state.payments[0].reversedAt?.getTime(), FIXED_NOW.getTime());
  assert.equal(state.maintenance[0].pendingPaise, 1_000_000);
  assert.equal(after.data.calculation.interestPaise, 60_000);
  assert.equal(
    state.audits.some((event) => event.action === "payment.reversed"),
    true
  );
});

test("allocation reversal is compare-and-set backed by a unique index", async () => {
  const { repository } = createMemoryRepository(seedDefaults());
  const mark: ReversalMark = {
    reversedAt: FIXED_NOW,
    reason: "duplicate reversal",
    actorId: "admin-a",
    reversalReference: "reversal-ref",
  };

  assert.equal(
    await repository.markAllocationReversed(SOCIETY_A, ALLOCATION_A, mark),
    true
  );
  assert.equal(
    await repository.markAllocationReversed(SOCIETY_A, ALLOCATION_A, mark),
    false
  );

  const indexes = PaymentAllocation.schema.indexes() as [Record<string, unknown>, Record<string, unknown>][];
  const uniquePaymentBillIndex = indexes.find(
    ([fields, options]) =>
      fields.paymentId === 1 && fields.billId === 1 && options.unique === true
  );

  assert.ok(uniquePaymentBillIndex);
});

test("cross-society access cannot read or calculate another society's bill", async () => {
  const { repository } = createMemoryRepository(seedDefaults());
  const engine = createEngine(repository);

  const calculation = await engine.calculate({
    societyId: SOCIETY_B,
    billId: BILL_A,
    actorId: "admin-b",
    actorRole: "admin",
    asOfDate: "2026-07-01",
  });
  const preview = await engine.preview({
    societyId: SOCIETY_B,
    billId: BILL_B,
    actorId: "user-b",
    actorRole: "resident",
    asOfDate: "2026-07-01",
  });
  const configs = await engine.listConfigs({
    societyId: SOCIETY_B,
    actorId: "user-b",
  });

  assert.equal(calculation.ok, false);
  assert.equal(calculation.status, 404);
  assert.ok(preview.ok);
  assert.ok(configs.ok);
  assert.equal(preview.data.calculation.configured, false);
  assert.equal(configs.data.length, 0);
});

test("residents cannot configure, calculate, waive or reverse", async () => {
  const { repository } = createMemoryRepository(seedDefaults());
  const engine = createEngine(repository);
  const actor = {
    societyId: SOCIETY_A,
    actorId: USER_A,
    actorRole: "resident" as const,
  };

  const config = await engine.createConfig({
    ...actor,
    effectiveFrom: "2026-04-01",
    annualRateBasisPoints: 1000,
    gracePeriodDays: 0,
    dayCountConvention: "THIRTY_360",
    roundingPolicy: "HALF_UP",
    reason: "Resident attempted rate change.",
  });
  const calculation = await engine.calculate({
    ...actor,
    billId: BILL_A,
    asOfDate: "2026-07-01",
  });
  const waiver = await engine.waive({
    ...actor,
    billId: BILL_A,
    amountPaise: 100,
    reason: "Resident attempted waiver.",
  });
  const reversal = await engine.reversePayment({
    ...actor,
    allocationId: ALLOCATION_A,
    reason: "Resident attempted reversal.",
  });

  for (const result of [config, calculation, waiver, reversal]) {
    assert.equal(result.ok, false);
    assert.equal(result.status, 403);
  }
});

test("waivers reduce payable interest and are audited exactly once", async () => {
  const { repository, state } = createMemoryRepository(seedDefaults());
  const engine = createEngine(repository);
  const admin = {
    societyId: SOCIETY_A,
    billId: BILL_A,
    actorId: "admin-a",
    actorRole: "admin" as const,
  };

  await engine.calculate({ ...admin, asOfDate: "2026-07-01" });
  const input = {
    ...admin,
    amountPaise: 8_000,
    reason: "Approved hardship concession.",
  };
  const first = await engine.waive(input);
  const second = await engine.waive(input);

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.data.waiver.id, first.data.waiver.id);
  assert.equal(state.bills[0].waivedInterestPaise, 8_000);
  assert.equal(
    state.bills[0].interestPaise -
      state.bills[0].paidInterestPaise -
      state.bills[0].waivedInterestPaise,
    40_000
  );
  assert.equal(
    state.audits.filter((event) => event.action === "interest.waived").length,
    1
  );
});

test("new configuration versions close the previous period and change future rates", async () => {
  const { repository, state } = createMemoryRepository(seedDefaults());
  const engine = createEngine(repository);

  const created = await engine.createConfig({
    societyId: SOCIETY_A,
    actorId: "admin-a",
    actorRole: "admin",
    effectiveFrom: "2026-04-01",
    annualRateBasisPoints: 1000,
    gracePeriodDays: 0,
    dayCountConvention: "THIRTY_360",
    roundingPolicy: "HALF_UP",
    reason: "Society approved a reduced rate from April.",
  });
  const past = await engine.createConfig({
    societyId: SOCIETY_A,
    actorId: "admin-a",
    actorRole: "admin",
    effectiveFrom: "2026-02-01",
    annualRateBasisPoints: 900,
    gracePeriodDays: 0,
    dayCountConvention: "THIRTY_360",
    roundingPolicy: "HALF_UP",
    reason: "Attempt to rewrite a historical rate.",
  });
  const calculation = await engine.calculate({
    societyId: SOCIETY_A,
    billId: BILL_A,
    actorId: "admin-a",
    actorRole: "admin",
    asOfDate: "2026-07-01",
  });

  assert.equal(created.ok, true);
  assert.equal(created.data.version, 2);
  assert.equal(state.configs[0].effectiveTo, "2026-04-01");
  assert.equal(past.ok, false);
  assert.equal(past.status, 409);
  assert.equal(calculation.ok, true);
  assert.equal(calculation.data.calculation.interestPaise, 45_000);
  assert.deepEqual(calculation.data.calculation.configVersions, [1, 2]);
  assert.equal(
    state.audits.some((event) => event.action === "interest.config_created"),
    true
  );
});

test("fully paid bills report no eligible interest", async () => {
  const { repository } = createMemoryRepository(
    seedDefaults()
  );
  const engine = createEngine(repository);
  repository.findBill = async (societyId, billId) =>
    billId === BILL_A
      ? baseBill({
          status: "paid",
          paymentStatus: "paid",
          paidPrincipalPaise: 1_000_000,
          outstandingPrincipalPaise: 0,
        })
      : null;

  const preview = await engine.preview({
    societyId: SOCIETY_A,
    billId: BILL_A,
    actorId: USER_A,
    actorRole: "resident",
    asOfDate: "2026-07-01",
  });

  assert.equal(preview.ok, true);
  assert.equal(preview.data.eligible, false);
  assert.equal(preview.data.calculation.interestPaise, 0);
});

test("duplicate payment requests share a deterministic allocation dedupe key", () => {
  const input = {
    requesterId: USER_A,
    maintenanceId: MAINTENANCE_A,
    societyId: SOCIETY_A,
    paymentMethod: "upi",
  };

  assert.equal(paymentDedupeKey(input), paymentDedupeKey({ ...input }));
  assert.notEqual(
    paymentDedupeKey(input),
    paymentDedupeKey({ ...input, societyId: SOCIETY_B })
  );
  assert.notEqual(
    paymentDedupeKey(input),
    paymentDedupeKey({ ...input, maintenanceId: "maintenance-b" })
  );
});
