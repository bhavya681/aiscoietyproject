import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import { connectDB } from "../app/lib/mongodb.ts";
import { recordMaintenancePayment } from "../app/lib/maintenanceService.ts";
import { interestService } from "../app/lib/interestService.ts";
import { financialYearForPeriod } from "../app/lib/billingRules.ts";

import User from "../app/models/User.ts";
import Society from "../app/models/Society.ts";
import Membership from "../app/models/Membership.ts";
import Bill from "../app/models/Bill.ts";
import Maintenance from "../app/models/Maintenance.ts";
import Invoice from "../app/models/Invoice.ts";
import Payment from "../app/models/Payment.ts";
import PaymentAllocation from "../app/models/PaymentAllocation.ts";
import InterestConfig from "../app/models/InterestConfig.ts";
import InterestCalculation from "../app/models/InterestCalculation.ts";
import InterestWaiver from "../app/models/InterestWaiver.ts";
import AuditLog from "../app/models/AuditLog.ts";
import IdempotencyKey from "../app/models/IdempotencyKey.ts";

let societyId = "";
let ownerId = "";
let residentId = "";
let adminId = "";
const userIds: string[] = [];
let counter = 0;

const stamp = () => `${Date.now()}-${++counter}`;

async function makeUser(email: string, role: "admin" | "resident"): Promise<string> {
  const user = await User.create({
    name: "WF User",
    email,
    password: "x",
    phone: "0000000000",
    address: "test",
    role,
  });
  userIds.push(String(user._id));
  return String(user._id);
}

async function makeBill(
  principalPaise: number,
  period: string
): Promise<{ bill: InstanceType<typeof Bill>; maintenance: InstanceType<typeof Maintenance>; invoice: InstanceType<typeof Invoice> }> {
  const s = stamp();
  const userId = await makeUser(`resident-${s}@wf.local`, "resident");
  const membership = await Membership.create({
    userId,
    societyId,
    role: "resident",
    status: "active",
  });

  const bill = await Bill.create({
    societyId,
    userId,
    membershipId: membership._id,
    billNumber: `BN-${s}`,
    billingPeriod: period,
    financialYear: financialYearForPeriod(period),
    issueDate: new Date("2026-01-01T00:00:00.000Z"),
    dueDate: new Date("2026-01-01T00:00:00.000Z"),
    principalPaise,
    paidPrincipalPaise: 0,
    outstandingPrincipalPaise: principalPaise,
    interestPaise: 0,
    paidInterestPaise: 0,
    waivedInterestPaise: 0,
    totalPayablePaise: principalPaise,
    outstandingPaise: principalPaise,
    status: "issued",
    paymentStatus: "unpaid",
    createdBy: ownerId,
  });

  const maintenance = await Maintenance.create({
    userId,
    societyId,
    billId: bill._id,
    monthlyAmount: principalPaise / 100,
    pendingAmount: principalPaise / 100,
    dueDate: new Date("2026-01-01T00:00:00.000Z"),
    status: "pending",
  });

  const invoice = await Invoice.create({
    userId,
    societyId,
    billId: bill._id,
    maintenanceId: maintenance._id,
    invoiceNumber: `INV-${s}`,
    amount: principalPaise / 100,
    dueDate: new Date("2026-01-01T00:00:00.000Z"),
    status: "unpaid",
  });

  return { bill, maintenance, invoice };
}

before(async () => {
  await connectDB();
  ownerId = await makeUser(`owner-${stamp()}@wf.local`, "admin");
  residentId = await makeUser(`resident-${stamp()}@wf.local`, "resident");
  adminId = await makeUser(`admin-${stamp()}@wf.local`, "admin");

  const s = stamp();
  const society = await Society.create({
    name: `WF Society ${s}`,
    slug: `wf-society-${s}`,
    inviteCode: `W${s}`.slice(-8),
    createdBy: ownerId,
  });
  societyId = String(society._id);

  await InterestConfig.create({
    societyId,
    version: 1,
    effectiveFrom: "2026-01-01",
    annualRateBasisPoints: 1200,
    gracePeriodDays: 0,
    dayCountConvention: "THIRTY_360",
    roundingPolicy: "HALF_UP",
    createdBy: adminId,
  });
});

after(async () => {
  const sFilter = { societyId };
  await PaymentAllocation.deleteMany(sFilter);
  await Payment.deleteMany(sFilter);
  await Invoice.deleteMany(sFilter);
  await Maintenance.deleteMany(sFilter);
  await Bill.deleteMany(sFilter);
  await InterestCalculation.deleteMany(sFilter);
  await InterestWaiver.deleteMany(sFilter);
  await InterestConfig.deleteMany(sFilter);
  await AuditLog.deleteMany(sFilter);
  await Membership.deleteMany(sFilter);
  await IdempotencyKey.deleteMany({ userId: { $in: userIds } });
  await Society.deleteMany({ _id: societyId });
  await User.deleteMany({ _id: { $in: userIds } });
  await mongoose.disconnect();
});

test("maintenance bill generation creates bill, maintenance and invoice", async () => {
  const { bill, maintenance, invoice } = await makeBill(1_000_000, "2026-01");

  const freshBill = await Bill.findById(bill._id).lean();
  assert.equal(freshBill!.outstandingPrincipalPaise, 1_000_000);
  assert.equal(freshBill!.status, "issued");

  const freshMaint = await Maintenance.findById(maintenance._id).lean();
  assert.equal(freshMaint!.status, "pending");

  const freshInv = await Invoice.findById(invoice._id).lean();
  assert.equal(freshInv!.status, "unpaid");
});

test("full payment submission confirms and settles bill, maintenance and invoice", async () => {
  const { bill, maintenance, invoice } = await makeBill(500_000, "2026-02");

  const result = await recordMaintenancePayment({
    maintenanceId: String(maintenance._id),
    requesterId: adminId,
    requesterRole: "admin",
    paymentMethod: "upi",
    societyId,
    idempotencyKey: `full-${stamp()}`,
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.fullySettled, true);
  assert.equal(result.remainingPaise, 0);

  const freshBill = await Bill.findById(bill._id).lean();
  assert.equal(freshBill!.status, "paid");
  assert.equal(freshBill!.paymentStatus, "paid");

  const freshMaint = await Maintenance.findById(maintenance._id).lean();
  assert.equal(freshMaint!.status, "paid");

  const freshInv = await Invoice.findById(invoice._id).lean();
  assert.equal(freshInv!.status, "paid");

  const payments = await Payment.find({ maintenanceId: maintenance._id }).lean();
  assert.equal(payments.length, 1);
  assert.equal(payments[0].status, "success");

  const allocations = await PaymentAllocation.find({ billId: bill._id }).lean();
  assert.equal(allocations.length, 1);
});

test("payment idempotency replays without creating a second payment", async () => {
  const { maintenance } = await makeBill(300_000, "2026-03");
  const key = `idem-${stamp()}`;

  const first = await recordMaintenancePayment({
    maintenanceId: String(maintenance._id),
    requesterId: adminId,
    requesterRole: "admin",
    paymentMethod: "cash",
    societyId,
    idempotencyKey: key,
  });
  const second = await recordMaintenancePayment({
    maintenanceId: String(maintenance._id),
    requesterId: adminId,
    requesterRole: "admin",
    paymentMethod: "cash",
    societyId,
    idempotencyKey: key,
  });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.replayed, true);

  const count = await Payment.countDocuments({ maintenanceId: maintenance._id });
  assert.equal(count, 1);
});

test("partial payment leaves a remaining balance and a second payment settles it", async () => {
  const { bill, maintenance } = await makeBill(400_000, "2026-04");

  const partial = await recordMaintenancePayment({
    maintenanceId: String(maintenance._id),
    requesterId: adminId,
    requesterRole: "admin",
    paymentMethod: "upi",
    societyId,
    amountPaise: 150_000,
    idempotencyKey: `partial-a-${stamp()}`,
  });
  assert.equal(partial.ok, true);
  if (!partial.ok) return;
  assert.equal(partial.fullySettled, false);
  assert.equal(partial.remainingPaise, 250_000);

  const midBill = await Bill.findById(bill._id).lean();
  assert.equal(midBill!.status, "partially_paid");
  assert.equal(midBill!.paidPrincipalPaise, 150_000);
  assert.equal(midBill!.outstandingPrincipalPaise, 250_000);

  const rest = await recordMaintenancePayment({
    maintenanceId: String(maintenance._id),
    requesterId: adminId,
    requesterRole: "admin",
    paymentMethod: "upi",
    societyId,
    amountPaise: 250_000,
    idempotencyKey: `partial-b-${stamp()}`,
  });
  assert.equal(rest.ok, true);
  assert.equal(rest.fullySettled, true);

  const finalBill = await Bill.findById(bill._id).lean();
  assert.equal(finalBill!.status, "paid");
  assert.equal(finalBill!.paidPrincipalPaise, 400_000);
});

test("interest calculation posts once and duplicate requests replay", async () => {
  const { bill } = await makeBill(1_000_000, "2026-05");

  const input = {
    societyId,
    billId: String(bill._id),
    actorId: adminId,
    actorRole: "admin" as const,
    asOfDate: "2026-07-01",
  };

  const first = await interestService.calculate(input);
  const second = await interestService.calculate(input);

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!first.ok || !second.ok) return;
  assert.equal(first.data.replayed, false);
  assert.equal(second.data.replayed, true);
  assert.equal(first.data.calculation.interestPaise, 60_000);

  const freshBill = await Bill.findById(bill._id).lean();
  assert.equal(freshBill!.interestPaise, 60_000);

  const calcCount = await InterestCalculation.countDocuments({ billId: bill._id });
  assert.equal(calcCount, 1);
});

test("waiver approval by admin reduces interest; resident waiver is rejected", async () => {
  const { bill } = await makeBill(1_000_000, "2026-06");

  await interestService.calculate({
    societyId,
    billId: String(bill._id),
    actorId: adminId,
    actorRole: "admin",
    asOfDate: "2026-07-01",
  });

  const residentWaiver = await interestService.waive({
    societyId,
    billId: String(bill._id),
    actorId: residentId,
    actorRole: "resident",
    amountPaise: 10_000,
    reason: "Resident attempted waiver.",
  });
  assert.equal(residentWaiver.ok, false);
  assert.equal(residentWaiver.status, 403);

  const adminWaiver = await interestService.waive({
    societyId,
    billId: String(bill._id),
    actorId: adminId,
    actorRole: "admin",
    amountPaise: 10_000,
    reason: "Approved hardship concession.",
  });
  assert.equal(adminWaiver.ok, true);

  const freshBill = await Bill.findById(bill._id).lean();
  assert.equal(freshBill!.waivedInterestPaise, 10_000);

  const waivers = await InterestWaiver.countDocuments({ billId: bill._id });
  assert.equal(waivers, 1);
});

test("payment reversal restores principal and is idempotent", async () => {
  const { bill, maintenance } = await makeBill(600_000, "2026-07");

  const pay = await recordMaintenancePayment({
    maintenanceId: String(maintenance._id),
    requesterId: adminId,
    requesterRole: "admin",
    paymentMethod: "bank_transfer",
    societyId,
    idempotencyKey: `rev-pay-${stamp()}`,
  });
  assert.equal(pay.ok, true);
  if (!pay.ok || !pay.allocationId) return;

  const reversed = await interestService.reversePayment({
    societyId,
    allocationId: pay.allocationId,
    actorId: adminId,
    actorRole: "admin",
    reason: "Payment recorded against the wrong bank reference.",
  });
  assert.equal(reversed.ok, true);

  const secondReversal = await interestService.reversePayment({
    societyId,
    allocationId: pay.allocationId,
    actorId: adminId,
    actorRole: "admin",
    reason: "Duplicate reversal attempt.",
  });
  assert.equal(secondReversal.ok, false);
  assert.equal(secondReversal.status, 409);

  const freshBill = await Bill.findById(bill._id).lean();
  assert.equal(freshBill!.paidPrincipalPaise, 0);
  assert.equal(freshBill!.outstandingPrincipalPaise, 600_000);
  assert.equal(freshBill!.status, "issued");

  const freshMaint = await Maintenance.findById(maintenance._id).lean();
  assert.notEqual(freshMaint!.status, "paid");
  assert.ok(freshMaint!.pendingAmount > 0);
});

test("ledger reconciliation: allocations equal bill paid totals", async () => {
  const { bill, maintenance } = await makeBill(250_000, "2026-08");

  const pay = await recordMaintenancePayment({
    maintenanceId: String(maintenance._id),
    requesterId: adminId,
    requesterRole: "admin",
    paymentMethod: "upi",
    societyId,
    idempotencyKey: `recon-${stamp()}`,
  });
  assert.equal(pay.ok, true);

  const freshBill = await Bill.findById(bill._id).lean();
  const allocations = await PaymentAllocation.find({ billId: bill._id }).lean();

  const allocPrincipal = allocations.reduce((sum, a) => sum + a.principalPaise, 0);
  const allocInterest = allocations.reduce((sum, a) => sum + a.interestPaise, 0);

  assert.equal(allocPrincipal, freshBill!.paidPrincipalPaise);
  assert.equal(allocInterest, freshBill!.paidInterestPaise);
});

test("financial year calculations run April to March", () => {
  assert.equal(financialYearForPeriod("2026-01"), "2025-2026");
  assert.equal(financialYearForPeriod("2026-03"), "2025-2026");
  assert.equal(financialYearForPeriod("2026-04"), "2026-2027");
  assert.equal(financialYearForPeriod("2026-12"), "2026-2027");
});

test("audit log consistency records financial actions", async () => {
  const actions = await AuditLog.find({ societyId }).select("action").lean();
  const set = new Set(actions.map((a) => a.action));

  assert.equal(set.has("payment.allocated") || set.has("payment.recorded"), true);
  assert.equal(set.has("interest.calculated"), true);
  assert.equal(set.has("payment.reversed"), true);
  assert.equal(set.has("interest.waived"), true);
});