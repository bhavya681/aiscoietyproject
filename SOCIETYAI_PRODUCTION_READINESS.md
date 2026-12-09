# SocietyAI — Production Readiness Report (legacy)

> This document contains earlier implementation evidence and is not the current release decision. See [PRODUCTION_READINESS.md](./PRODUCTION_READINESS.md) and [SECURITY_AUDIT.md](./SECURITY_AUDIT.md) for the 2026-12-09 security audit.

_Generated: 2026-12-01_
_Scope: Platform Main Admin authentication, bootstrap, RBAC, database indexes, and financial workflow integrity._

---

## 1. Tests Executed

All tests run against an **isolated MongoDB database** (`societyai_test`, separate namespace on the same Atlas cluster). Production records were never touched. Test runner: `node --test --experimental-strip-types` with a project alias resolver (`scripts/register-alias.mjs`).

| Suite | File | Tests |
|-------|------|-------|
| Money math | `tests/money.test.ts` | 5 |
| Interest math | `tests/interestMath.test.ts` | 14 |
| Interest engine (in-memory) | `tests/interestEngine.test.ts` | 11 |
| Billing rules / financial year | `tests/billingRules.test.ts` | 4 |
| Rate limiting (DB) | `tests/rateLimit.test.ts` | 3 |
| Platform admin auth + RBAC (DB) | `tests/platformAuth.test.ts` | 11 |
| Financial workflow (DB, synthetic data) | `tests/financialWorkflow.test.ts` | 10 |
| **Total** | | **58** |

Static analysis:
- `npm run typecheck` (`tsc --noEmit`): **PASS** (0 errors).
- `npm run lint` (`eslint`): **0 errors**, 81 warnings (all pre-existing `no-unused-vars` in unrelated files).

---

## 2. Passed and Failed Tests

- **Passed: 58 / 58.**
- **Failed: 0.**

Failures encountered during verification were caused by real defects in the implementation and were fixed (see §7). No test remains failing.

---

## 3. Authentication Verification

Custom JWT auth (`app/lib/auth.ts`, httpOnly `token` cookie or `Authorization: Bearer`). Platform gate reads `User.platformAdmin` from the DB on **every** request (not from the JWT), so revocation is immediate.

Verified access matrix (`tests/platformAuth.test.ts`, both API guard `requirePlatformAdmin` and page guard `requirePlatformAdminOrRedirect`):

| Scenario | Expected | Result |
|----------|----------|--------|
| No token | 401 / redirect to `/login` | PASS |
| Resident | 403 / redirect `error=unauthorized` | PASS |
| Society owner (no platformAdmin) | 403 | PASS |
| Society admin (no platformAdmin) | 403 | PASS |
| Platform admin, **no active society** | allowed | PASS |
| Platform admin, **also a resident member** | allowed | PASS |
| Direct API access without platformAdmin | 403 | PASS |
| Revoke `platformAdmin` in DB | access removed immediately | PASS |
| Forged JWT `platformAdmin=true`, DB flag false | 403 (DB is source of truth) | PASS |

---

## 4. Platform Admin Bootstrap Instructions

Script: `scripts/promote-platform-admin.ts` (one-time, idempotent, audited). **No public promotion endpoint exists**; the only HTTP route (`app/api/platform/users/[id]/platform-admin/route.ts`) is guarded by `requirePlatformAdmin` and forbids self-modification.

Requirements enforced by the script:
- Target user must already exist (never creates a user).
- Exactly one of `ADMIN_USER_ID` or `ADMIN_EMAIL`.
- `CONFIRM_PROMOTION=yes` required.
- `PROMOTION_REASON` required (min 10 chars).
- Optional `ADMIN_EMAIL_CONFIRM` — wrong-account guard when promoting by id.
- Never hardcodes credentials; reads `MONGODB_URI`/`JWT_SECRET` from env.
- Records `platform_admin.granted` in the audit log; idempotent re-runs are also audited.

Exact command (PowerShell, from repo root):

```powershell
$env:ADMIN_EMAIL="you@example.com"; $env:CONFIRM_PROMOTION="yes"; $env:PROMOTION_REASON="Bootstrap initial platform main admin"; npm run promote:platform-admin
```

Then log in at `/login` and open `/main-admin`.

> The first platform admin (`bhavyawade2@gmail.com`) was already promoted during the implementation session with explicit approval; `platformAdmin=true` and an audit entry (`requestId promo-19116272dc93e467`) were verified in the database.

---

## 5. Database Index Changes

Existing indexes were inspected across all 16 models before any change. **No new indexes were added** — coverage is already complete for all required areas, and additions would duplicate existing ones:

- Society membership: `Membership {userId,societyId}` unique + `{societyId}`.
- Cross-society payments: `Payment {societyId,createdAt}`, `{societyId,status,createdAt}`, `{userId,createdAt}`, `{billId,createdAt}`, `{societyId,idempotencyKey}`, `{societyId,reversedAt}`.
- Maintenance: `{userId,dueDate}`, `{societyId,dueDate}`, `{billId}`, `{societyId,status,dueDate}`.
- Interest calculations: `InterestCalculation` (6 indexes incl. `{societyId,billId,status}`, `{societyId,billId,asOfDate}`, `{societyId,calculationTimestamp}`).
- Waivers: `InterestWaiver` (4 indexes).
- Reversals: `Payment`/`PaymentAllocation` `{societyId,reversedAt}`.
- Audit logs: `{societyId,createdAt}`, `{societyId,action,createdAt}`, `{entityType,entityId}`.
- Date-based analytics: `createdAt`/`dueDate`/`billingPeriod` indexes across Payment, Maintenance, Bill, AuditLog, Message, InterestCalculation.

Verification (`scripts/verify-indexes.ts`): **70 indexes build successfully, 0 duplicates.**

Schema change made: `AuditLog.societyId` changed from `ObjectId` to `Mixed` so the platform-level sentinel value `"platform"` can be stored (previously platform-level audit writes always failed validation).

---

## 6. Financial Integrity Results

`tests/financialWorkflow.test.ts` (real services + real Mongoose repository, synthetic data, isolated DB):

| Area | Result |
|------|--------|
| Maintenance bill generation (bill + maintenance + invoice) | PASS |
| Full payment submission & confirmation (bill/maintenance/invoice → paid) | PASS |
| Payment idempotency (no double payment) | PASS |
| Partial payment → remaining balance → second payment settles | PASS |
| Interest calculation posts once; duplicate request replays | PASS |
| Waiver approval (admin) reduces interest; resident waiver rejected (403) | PASS |
| Payment reversal restores principal; double reversal rejected (409) | PASS |
| Ledger reconciliation (allocations == bill paid totals) | PASS |
| Financial year (April–March) | PASS |
| Audit log consistency (payment/interest/reversal/waiver actions) | PASS |

---

## 7. Security Findings

Critical issues found and fixed during verification:
1. **Mongoose 9 pipeline updates were broken at runtime** — `billPipelineUpdate(...)` returns an aggregation array, but `findOneAndUpdate` calls omitted `updatePipeline: true`. **Every bill-backed payment and interest/waiver/reversal post failed in production.** Fixed in `maintenanceService.ts` and `interestRepository.ts`.
2. **`scoped()` called `.session()` on `Model.create()`** in `interestRepository.ts` (insertConfig/insertCalculation/insertWaiver) — crashed inside transactions. Fixed.
3. **Full payments always returned 409** — `syncBillMirror` marked the maintenance `paid` before the `status: {$ne:"paid"}` guard ran. Reordered so the guard runs first. Fixed.
4. **Platform-level audit log could never be written** — `AuditLog.societyId` typed `ObjectId` but callers pass `"platform"`. Fixed (Mixed).
5. **Bootstrap/test scripts could not resolve `@/` path aliases** — added `scripts/register-alias.mjs` resolver hook.

Outstanding security/deployment risks (NOT code defects, require operator action):
- **Weak `JWT_SECRET`** (`1234567890`) and weak/default admin password are committed in `.env`. Must be replaced with strong secrets before production.
- **No dev/prod database separation** — single `MONGODB_URI`; a separate production DB/credentials are strongly advised.
- **`COOKIE_SECURE` must be `true`** under HTTPS in production.
- 81 lint warnings (unused imports) — cosmetic, no security impact.

---

## 8. Remaining Bugs

- No functional/test-failing bugs remain.
- Non-blocking: Mongoose deprecation warnings (`new` option in `rateLimit.ts`), 81 unused-variable lint warnings, missing project README. None affect correctness.

---

## 9. Deployment Requirements

1. Set strong `JWT_SECRET` and strong admin credentials; remove secrets from source control.
2. Use a dedicated production database and restrict network access.
3. Set `COOKIE_SECURE=true` (HTTPS only).
4. Run `npm run build` and `npm run start` (Node runtime, not edge) — transactions require a replica-set MongoDB (Atlas is fine).
5. Run `scripts/verify-indexes.ts` once against production to confirm all 70 indexes exist.
6. Promote the first platform admin via `scripts/promote-platform-admin.ts` (requires explicit confirmation).
7. Configure `DNS_SERVERS` if the host cannot resolve Atlas SRV records.

---

## 10. Final Production Readiness Decision

**NOT YET PRODUCTION-READY.**

All 58 automated tests pass, typecheck is clean, the RBAC matrix is verified, indexes are confirmed, and the financial workflow is proven correct on an isolated database. However, production readiness is **blocked** on operational/security items that are outside code and must be completed by the operator:

- Replace the committed weak `JWT_SECRET` and default admin password.
- Establish a separate production database with least-privilege credentials.
- Enforce `COOKIE_SECURE=true` over HTTPS.

Once §9 items 1–3 are completed, the application is functionally ready for production deployment.
