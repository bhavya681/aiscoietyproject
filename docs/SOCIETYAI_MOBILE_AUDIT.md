# SocietyAI Mobile Audit

**Date:** 2026-12-02
**Mobile repo:** `E:\aiscoietymibileapp` (Expo SDK 58, RN 0.88, Expo Router, Zustand, TanStack Query, SecureStore)
**Backend:** `E:\aiscoietyproject` (Next.js) via `EXPO_PUBLIC_API_URL`

## Architecture
- Auth: Bearer JWT stored in SecureStore (`src/store/auth-store.ts`, `src/api/client.ts`). Cookie fallback header on native only.
- API client: centralized axios with 401 handling, network error normalization.
- State: Zustand stores (auth, theme, assistant); TanStack Query for server state.
- Navigation: Expo Router file-based; `(tabs)` for resident, `admin/` for society admin, `main-admin/` new.

## Screens Present
Resident: `(tabs)/index` dashboard, `maintenance`, `payments`, `assistant`, `society-chat`, `profile`; `societies`, `invoice/[id]`, `appearance`, `onboarding`, `(auth)/login|signup`.
Society admin: `admin/index` + admin components (maintenance row, raise-maintenance sheet, resident row).
Platform admin: `main-admin/index` (new, dashboard scaffold).

## Web vs Mobile Comparison

| Web feature | Mobile | Status |
|---|---|---|
| Resident dashboard | (tabs)/index | COMPLETE |
| Maintenance dues/pay | maintenance + pay sheets | COMPLETE |
| Payment history | payments | COMPLETE |
| Invoice view/share/PDF | invoice/[id] (expo-print/share) | COMPLETE |
| Society create/join/switch | societies + switcher | COMPLETE |
| AI assistant | assistant + use-assistant | COMPLETE |
| Society chat | society-chat | COMPLETE |
| Profile | profile | COMPLETE |
| Society admin (members, maintenance, billing) | admin/index | PARTIAL (no interest config UI, no audit UI) |
| Platform dashboard | main-admin/index | PARTIAL (API layer done, UI scaffold) |
| Platform societies/payments/interest/waivers/reversals/audit/users/analytics/alerts/health | none | MISSING |
| Push notifications | none | MISSING |
| Biometric auth | none | MISSING |
| Offline sync | none | MISSING |

## API Compatibility
- Mobile `src/api/platform.ts` targets all `/api/platform/*` routes verified in web repo.
- Bearer auth accepted by backend (`lib/auth.ts`, `platformAuth.ts`).
- `platformAdmin` now surfaced in Profile type; `isPlatformAdmin()` helper added.

## Gaps / Risks
- No role-aware tab gating yet; Main Admin reachable by route only.
- Society admin interest/audit UIs missing on mobile.
- No E2E/RBAC tests on mobile.
- Token refresh unsupported by backend (7-day JWT, no refresh endpoint) — session expiry handled via 401.
## Newly Added (2026-12-07)
- /api/admin/financial-summary, /api/admin/charts added; mobile API helpers added.

