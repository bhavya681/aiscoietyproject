import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

import {
  getRequestToken,
  signAuthToken,
  verifyAuthToken,
} from "../app/lib/auth.ts";
import { requireCronSecret } from "../app/lib/cronAuth.ts";

function request(headers: Record<string, string> = {}, cookie?: string) {
  return {
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    cookies: { get: (name: string) => name === "token" && cookie ? { value: cookie } : undefined },
  } as never;
}

test("JWTs are constrained to the configured algorithm and claims", () => {
  const token = signAuthToken({ userId: "507f1f77bcf86cd799439011", role: "resident" });
  const verified = verifyAuthToken(token);

  assert.equal(verified?.userId, "507f1f77bcf86cd799439011");
  assert.equal(verified?.role, "resident");
  assert.equal(verifyAuthToken(`${token}tampered`), null);

  const wrongIssuer = jwt.sign(
    { userId: "507f1f77bcf86cd799439011", role: "resident" },
    process.env.JWT_SECRET!,
    { expiresIn: "1h", issuer: "wrong-issuer", audience: "society-ai-api" }
  );
  assert.equal(verifyAuthToken(wrongIssuer), null);
});

test("request token prefers a bearer token over a cookie", () => {
  assert.equal(
    getRequestToken(request({ authorization: "Bearer mobile-token" }, "browser-token")),
    "mobile-token"
  );
  assert.equal(getRequestToken(request({}, "browser-token")), "browser-token");
});

test("cron authentication requires the configured secret", () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "cron-secret-for-test";

  try {
    const valid = requireCronSecret(request({ authorization: "Bearer cron-secret-for-test" }));
    const invalid = requireCronSecret(request({ authorization: "Bearer wrong" }));
    assert.equal(valid.ok, true);
    assert.equal(invalid.ok, false);
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
