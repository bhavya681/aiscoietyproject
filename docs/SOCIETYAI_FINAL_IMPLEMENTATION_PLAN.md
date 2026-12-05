# SocietyAI Final Implementation Plan

**Date:** 2026-12-02
**Principle:** No client-side financial calc; all money via backend; backend is source of truth for roles.

## Feature Classification

### P0 — Critical security & financial integrity
- Bearer auth + SecureStore (done), 401/403 handling (done), idempotency (backend done).
- RBAC: `platformAdmin` only via `User.platformAdmin===true` (mobile helper added).
- Audit logging on all financial writes (backend done).

### P1 — Essential society management
- Society admin mobile: interest config UI, audit UI (gap).
- Platform admin mobile full screen set (gap).
- Bill amendment + period locking (backend gap).

### P2 — Communication & WhatsApp
- WhatsApp Cloud API (per-message pricing), templates, webhooks, opt-in.

### P3 — AI & automation
- Conversation persistence, token budgets, admin-configurable AI usage.

### P4 — Advanced optional
- Expenses/accounting, complaints, announcements, meetings, visitors, parking.

### P5 — Future
- Subscription/billing for platform, push notifications, biometric, offline sync.

## Milestones (independently testable)

**M1 — Mobile RBAC & Navigation (P0/P1)**
- Deps: none. Web: none. Mobile: gate tabs by `isPlatformAdmin`, add Main Admin entry, switch experience. DB: none. Test: resident cannot see admin entry; platform admin sees it. Effort: 3–5d.

**M2 — Platform Admin Mobile Screens (P1)**
- Deps: M1. Mobile: societies, payments, interest, waivers, reversals, audit, users, analytics, alerts, health screens using `src/api/platform.ts`. Test: each screen loads with platform-admin token; 403 for resident. Effort: 8–12d.

**M3 — Society Admin Mobile Completion (P1)**
- Deps: none. Mobile: interest config + audit screens. Test: owner/admin access; resident blocked. Effort: 4–6d.

**M4 — PDF Architecture (P1/P2)**
- Deps: none. Backend: pdf-lib deterministic invoices/receipts/statements; AI only explanatory text. Test: totals match DB. Effort: 5–8d.

**M5 — WhatsApp Integration (P2)**
- Deps: Meta app, WABA, test number (unverified). Backend: service, webhook, templates, queue. Test: sandbox send/receive. Effort: 10–15d + external verification.

**M6 — AI Hardening (P3)**
- Deps: none. Backend: token tracking, rate limits, usage config. Effort: 3–5d.

**M7 — Background Jobs (P1/P2)**
- Deps: host cron. Backend: auto bill gen, reminders, interest scheduling. Effort: 4–6d.

## Security Requirements
- No secrets in client; `EXPO_PUBLIC_*` only.
- Server re-verifies platformAdmin every request.
- Destructive financial actions require confirmation + audit.

## Completion Criteria
- Typecheck + lint pass; RBAC tests pass; financial regression tests pass; Expo Doctor clean; Android build verified before replacing APK.