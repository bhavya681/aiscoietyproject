# Production Security Checklist

## Release blockers

- [x] Upgrade vulnerable production dependencies and regenerate `package-lock.json`.
- [x] `npm audit --omit=dev` reports zero vulnerabilities.
- [ ] Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` in CI.
- [ ] Run integration tests against an isolated MongoDB replica set.
- [ ] Set a unique high-entropy `JWT_SECRET`.
- [ ] Set a unique high-entropy `CRON_SECRET` and verify Vercel cron requests use it.
- [ ] Set `COOKIE_SECURE=true` and serve the web app only over HTTPS.
- [ ] Remove default/weak admin credentials and rotate any exposed values.
- [ ] Use a dedicated production database and least-privilege MongoDB user.
- [ ] Verify MongoDB network access allows only the application/operations networks.

## Authorization and tenant isolation

- [ ] Test resident, society-admin, and platform-admin access matrices for every admin route.
- [ ] Test cross-society IDs for bills, payments, maintenance, reports, notifications, chats, flats, and audit logs.
- [ ] Test revoked platform-admin flags and incremented session versions immediately invalidate access.
- [ ] Test pending/invited memberships cannot access society data before flat approval.
- [ ] Confirm society admin edits obey the 12-month rule and locked-period workflow.

## Operations and monitoring

- [ ] Configure alerting for repeated 401/403/429 responses, cron failures, payment failures, and audit-log write failures.
- [ ] Confirm logs never include passwords, bearer tokens, reset tokens, API keys, or database URIs.
- [ ] Verify email/WhatsApp providers are real production integrations, not console stubs.
- [ ] Enable dependency and secret scanning in CI.
- [ ] Run an authenticated external DAST/penetration test before launch.
