# AISociety / HOMORA enhancement audit

## Baseline

- Next.js 16.5.1 App Router with route handlers under `app/api`.
- JWT authentication is shared by browser cookies and Expo bearer tokens.
- MongoDB/Mongoose models are already used for societies, memberships, buildings,
  wings, flats, bills, payments, maintenance, financial periods, notifications,
  and audit logs.
- Society authorization is resolved from the signed-in user's active membership;
  platform-admin access is checked separately.
- Existing flat-assignment requests already provide pending/approve/reject flow,
  notifications, and audit entries.
- Resident joining and committee/Watchman role requests now share a pending
  `RoleApplication` workflow with review history, authority checks, duplicate
  pending protection, audit logs, notifications, and platform-admin override.
- Existing billing already includes integer-paise amounts, April-March financial
  periods, payment allocation, interest/waiver/reversal workflows, and cron
  locking.

## Gaps found

- The role/application and Watchman foundation was missing; it is now present in
  the backend, website, and Expo application.
- Current financial-period model is monthly open/locked rather than a separate
  annual close state; annual close/unlock enhancements need a migration plan.

## Implementation order used

1. Extend membership role types and explicit society permissions.
2. Add Watchman assignment, duty, location, checkpoint, and patrol-log models.
3. Add authenticated society-scoped Watchman/admin APIs with audit records,
   duplicate-duty protection, active-duty location validation, and checkpoint
   replay protection.
4. Add Watchman and Security & Watchmen website surfaces using real APIs.
5. Add tests and run typecheck, targeted lint, and the existing test suite.
6. Integrate the Expo app only after the website/API contract is verified.

## Joining and role-approval delivery

- Website: `/role-applications` provides pending, approved, rejected, and revoked
  queues for the active society.
- Expo: society joining can submit resident or committee/Watchman requests;
  administrators review them in the Role applications tab; applicants can view
  their own status at `/role-applications`.
- Approval activates the requested membership role only after authorization. A
  Watchman approval also activates the existing Watchman assignment using the
  submitted shift and patrol details.
- Existing flat association approval and visitor/delivery workflows remain in
  place and are linked to resident applications where applicable.

Financial and visitor features remain behind the existing services until their
state transitions can be implemented against the existing records rather than
introducing parallel ledgers.
