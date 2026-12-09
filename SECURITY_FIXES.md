# Security Fixes Applied

**Date:** 2026-12-09

## Authentication and sessions

- Added JWT issuer and audience claims plus an explicit HS256 verification allow-list.
- Added database-backed `sessionVersion` validation to authenticated API handlers and server platform-admin guards.
- Forced secure auth cookies in production.
- Made password-reset token consumption atomic and one-time under concurrent requests.
- Added maximum password lengths to reduce bcrypt abuse.

## Abuse prevention

- Added IP and account throttles for login.
- Added IP throttling for signup, reset requests, reset-token verification, and invite-code hierarchy previews.
- Added a 1 MiB declared API request-body limit at the proxy boundary.

## Perimeter and transport

- Changed the Next.js proxy matcher to cover every `/api/:path*` route.
- Kept only explicit unauthenticated exceptions: login, signup, logout, reset-token POST/PATCH, and invite-code preview GET.
- Kept cron routes outside user-JWT authentication so their `CRON_SECRET` handler gate can validate them.
- Switched cron-secret comparison to `timingSafeEqual`.
- Added CSP, HSTS in production, frame protection, MIME sniffing protection, referrer policy, and permissions policy headers.
- Added `Idempotency-Key` to the CORS allowed-header list for native clients.

## Dependency remediation

- Updated Next.js and `eslint-config-next` to `16.5.1`.
- Updated Mongoose to `9.13.3` and the resolved MongoDB driver to `7.9.1`.
- Pinned patched transitive resolutions for Handlebars `4.7.10` and source-map-js `1.3.0`; the lockfile also resolves Sharp `0.35.6`.
- Regenerated `package-lock.json` and verified `npm audit --omit=dev --json` reports zero vulnerabilities.

## Not silently changed

- No production database, Vercel environment, user, admin, or financial record was modified.
- No production deployment was performed; promotion through CI/deployment remains subject to the operational checks in `PRODUCTION_READINESS.md`.
