import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import type { NextRequest } from "next/server";

import { connectDB } from "../app/lib/mongodb.ts";
import { signAuthToken } from "../app/lib/auth.ts";
import { requirePlatformAdmin, requirePlatformAdminOrRedirect } from "../app/lib/platformAuth.ts";
import { __setMock } from "./mocks/next-headers.mjs";
import User from "../app/models/User.ts";
import Membership from "../app/models/Membership.ts";
import Society from "../app/models/Society.ts";

const ids: string[] = [];
let societyId = "";

function makeRequest(token?: string): NextRequest {
  return {
    headers: { get: () => null },
    cookies: { get: (name: string) => (name === "token" && token ? { value: token } : undefined) },
  } as unknown as NextRequest;
}

async function createUser(email: string, platformAdmin: boolean): Promise<string> {
  const user = await User.create({
    name: "Test User",
    email,
    password: "x",
    phone: "0000000000",
    address: "test",
    platformAdmin,
  });
  ids.push(String(user._id));
  return String(user._id);
}

before(async () => {
  await connectDB();
  const ownerId = await createUser(`society-owner-${Date.now()}@test.local`, false);
  const stamp = Date.now();
  const society = await Society.create({
    name: `Test Society ${stamp}`,
    slug: `test-society-${stamp}`,
    inviteCode: `T${stamp}`.slice(-8),
    createdBy: ownerId,
  });
  societyId = String(society._id);
});

after(async () => {
  if (societyId) {
    await Membership.deleteMany({ societyId });
    await Society.deleteMany({ _id: societyId });
  }
  if (ids.length) {
    await User.deleteMany({ _id: { $in: ids } });
  }
  await mongoose.disconnect();
});

test("no token is rejected with 401", async () => {
  const result = await requirePlatformAdmin(makeRequest());
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 401);
});

test("resident cannot pass the platform admin gate (403)", async () => {
  const id = await createUser(`resident-${Date.now()}@test.local`, false);
  const token = signAuthToken({ userId: id, role: "resident", platformAdmin: false });
  const result = await requirePlatformAdmin(makeRequest(token));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 403);
});

test("society owner without platformAdmin cannot pass (403)", async () => {
  const id = await createUser(`owner-${Date.now()}@test.local`, false);
  await Membership.create({ userId: id, societyId, role: "owner", status: "active" });
  const token = signAuthToken({ userId: id, role: "admin", platformAdmin: false });
  const result = await requirePlatformAdmin(makeRequest(token));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 403);
});

test("society admin without platformAdmin cannot pass (403)", async () => {
  const id = await createUser(`socadmin-${Date.now()}@test.local`, false);
  await Membership.create({ userId: id, societyId, role: "admin", status: "active" });
  const token = signAuthToken({ userId: id, role: "admin", platformAdmin: false });
  const result = await requirePlatformAdmin(makeRequest(token));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 403);
});

test("platform admin with no active society can pass", async () => {
  const id = await createUser(`platform-no-soc-${Date.now()}@test.local`, true);
  const token = signAuthToken({ userId: id, role: "resident", platformAdmin: true });
  const result = await requirePlatformAdmin(makeRequest(token));
  assert.equal(result.ok, true);
});

test("platform admin who is also a resident member can pass", async () => {
  const id = await createUser(`platform-resident-${Date.now()}@test.local`, true);
  await Membership.create({ userId: id, societyId, role: "resident", status: "active" });
  const token = signAuthToken({ userId: id, role: "resident", platformAdmin: true });
  const result = await requirePlatformAdmin(makeRequest(token));
  assert.equal(result.ok, true);
});

test("revoking platformAdmin in the DB immediately removes access", async () => {
  const id = await createUser(`revoke-${Date.now()}@test.local`, true);
  const token = signAuthToken({ userId: id, role: "admin", platformAdmin: true });

  const before = await requirePlatformAdmin(makeRequest(token));
  assert.equal(before.ok, true);

  await User.findByIdAndUpdate(id, { $set: { platformAdmin: false } });

  const afterRevoke = await requirePlatformAdmin(makeRequest(token));
  assert.equal(afterRevoke.ok, false);
  if (!afterRevoke.ok) assert.equal(afterRevoke.response.status, 403);
});

test("a forged token with platformAdmin=true but no DB flag is rejected", async () => {
  const id = await createUser(`forged-${Date.now()}@test.local`, false);
  const token = signAuthToken({ userId: id, role: "resident", platformAdmin: true });
  const result = await requirePlatformAdmin(makeRequest(token));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.response.status, 403);
});

async function runPageGuard(token?: string): Promise<{ redirected: boolean; url?: string; auth?: unknown }> {
  __setMock({
    headers: { get: () => null },
    cookies: { get: (name: string) => (name === "token" && token ? { value: token } : undefined) },
  });
  try {
    const auth = await requirePlatformAdminOrRedirect();
    return { redirected: false, auth };
  } catch (error) {
    const digest = (error as { digest?: string })?.digest ?? (error as Error)?.message ?? "";
    return { redirected: true, url: digest };
  }
}

test("page guard redirects unauthenticated users to login", async () => {
  const result = await runPageGuard();
  assert.equal(result.redirected, true);
  assert.match(result.url ?? "", /\/login\?redirect=\/main-admin/);
});

test("page guard redirects a resident to unauthorized", async () => {
  const id = await createUser(`page-resident-${Date.now()}@test.local`, false);
  const token = signAuthToken({ userId: id, role: "resident", platformAdmin: false });
  const result = await runPageGuard(token);
  assert.equal(result.redirected, true);
  assert.match(result.url ?? "", /error=unauthorized/);
});

test("page guard admits a platform admin without an active society", async () => {
  const id = await createUser(`page-platform-${Date.now()}@test.local`, true);
  const token = signAuthToken({ userId: id, role: "resident", platformAdmin: true });
  const result = await runPageGuard(token);
  assert.equal(result.redirected, false);
  assert.equal((result.auth as { platformAdmin?: boolean })?.platformAdmin, true);
});