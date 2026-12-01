import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";

import { checkRateLimit } from "../app/lib/rateLimit.ts";

after(async () => {
  await mongoose.disconnect();
});

const run = randomBytes(4).toString("hex");

test("checkRateLimit allows requests below the limit", async () => {
  const key = `test-allow-${run}`;
  const first = await checkRateLimit(key, 3, 60_000);
  const second = await checkRateLimit(key, 3, 60_000);

  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 1);
});

test("checkRateLimit blocks requests above the limit", async () => {
  const key = `test-block-${run}`;
  await checkRateLimit(key, 2, 60_000);
  await checkRateLimit(key, 2, 60_000);
  const third = await checkRateLimit(key, 2, 60_000);

  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);
});

test("a flood of unique keys does not reset active limits", async () => {
  const activeKey = `test-prune-active-${run}`;
  await checkRateLimit(activeKey, 5, 600_000);

  for (let index = 0; index < 120; index += 1) {
    await checkRateLimit(`test-prune-flood-${run}-${index}`, 1, 60_000);
  }

  const next = await checkRateLimit(activeKey, 5, 600_000);

  assert.equal(next.allowed, true);
  assert.equal(next.remaining, 3);
});