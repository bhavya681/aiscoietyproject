# SocietyAI Security Audit

**Audit date:** 2026-12-09  
**Scope:** Next.js API/web application, authentication, authorization, financial routes, cron routes, PDF/report routes, AI routes, configuration, tests, and production dependencies.

## Executive result

Code-level security hardening is applied and the production dependency audit is clean. The application is **not production-ready yet** because production secret/database operations, a complete database-backed integration run, repository-wide lint debt, and external security-scan coverage still require verification.

## Findings

| ID | Severity | Status | Finding |
|---|---|---|---|
| SEC-01 | High | Fixed | The proxy now covers every `/api/:path*` route, with explicit public auth/join-preview exceptions and cron-secret routes. |
| SEC-02 | High | Fixed | Password-reset token consumption is atomic and one-time under concurrent requests. |
| SEC-03 | High | Fixed | Authenticated API handlers and server platform-admin guards now validate the database-backed `sessionVersion`. |
| SEC-04 | Medium | Fixed | Login, signup, reset, and invite-code flows have dedicated IP/account throttles. |
| SEC-05 | Medium | Fixed | Cron secret comparison uses length-safe `timingSafeEqual`. |
| SEC-06 | Medium | Fixed | JWT verification constrains HS256 plus issuer and audience claims. |
| SEC-07 | Medium | Fixed | Production auth cookies are forced secure. |
| SEC-08 | Low | Fixed | The proxy rejects API requests with a declared body larger than 1 MiB. |
| SEC-09 | Low | Fixed | CSP, HSTS in production, frame, MIME-sniffing, referrer, and permissions headers were added. |
| DEP-01 | Critical | Fixed | Production dependencies were updated and the lockfile regenerated: Next.js/eslint-config-next `16.5.1`, Mongoose `9.13.3`/MongoDB driver `7.9.1`, Handlebars `4.7.10`, Sharp `0.35.6`, and source-map-js `1.3.0`. `npm audit --omit=dev --json` reports zero vulnerabilities. |
| OPS-01 | High | Open | Production must use strong, unique `JWT_SECRET`, `CRON_SECRET`, and admin credentials. Rotate values that have ever been shared or used outside a disposable test database. |
| OPS-02 | High | Open | Use a dedicated least-privilege production MongoDB database and credentials. Never point tests or local development at production. |
| TEST-01 | Medium | Open | Targeted tests and production build pass, but the complete test command stalled at the configured external MongoDB connection and was stopped. An isolated CI/test MongoDB replica set is required. |
| SCAN-01 | Medium | Open | The connected Daybreak/GitHub search returned no repository for `bhavya681/aiscoietyproject`; no cloud scan result is claimed. |

## Verified strengths

- Society authorization is based on active Membership rows and society roles, not only the global user role.
- Platform admin authorization is re-read from the database.
- Bills and payments use integer paise values, idempotency, dedupe, and financial-period locking controls.
- PDF/report routes use society-scoped authorization and private/no-store responses.
- Audit-log sanitization redacts password/token/secret/authorization/cookie-like keys.
- Cron handlers require `CRON_SECRET` and are excluded from user-JWT authentication only so their own secret gate can run.
- No secret-pattern matches were found in tracked non-environment files during the local scan.

## Review limitations

This is a code and dependency audit, not a penetration test. Production deployment settings, MongoDB network rules, Vercel environment values, email provider delivery, payment-provider configuration, mobile secure storage, and external cloud scanner coverage require operator verification.
