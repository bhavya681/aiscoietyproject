# Security Test Report

**Date:** 2026-12-09

## Passed

| Check | Result |
|---|---|
| `npm.cmd run typecheck` | PASS |
| Security, money, billing-rules, and interest-math tests (26 tests) | PASS: 26, fail: 0 |
| Targeted ESLint for all modified security files | PASS: 0 errors, 0 warnings |
| Production build with locked Next.js 16.5.1 toolchain | PASS: compilation, TypeScript, static generation, and route output |
| JWT algorithm/issuer/audience tests | PASS |
| Bearer-vs-cookie token selection test | PASS |
| Timing-safe cron-secret gate test | PASS |
| Tracked-file secret-pattern scan excluding environment files | No matches reported |
| `npm.cmd audit --omit=dev --json` | PASS: 0 production vulnerabilities |

## Incomplete or blocked

- `npm.cmd test` passed the initial unit suites, then stalled while opening the configured external MongoDB test connection. It was stopped. No claim is made that the full integration suite passed in this audit.
- Full `npm.cmd run lint` remains FAILING on the existing repository baseline: 290 errors and 172 warnings across unrelated files. The targeted security-file lint is clean.
- The first build invocation was blocked by sandbox access to Google Fonts; the network-enabled verification completed successfully with the locked Next.js 16.5.1 toolchain.
- The Daybreak/GitHub repository search returned no repository, so no cloud scan result is available.

## Dependency audit summary

The production dependency tree was updated and the lockfile regenerated. `npm audit --omit=dev --json` reports zero vulnerabilities. Continue monitoring all dependencies, including dev dependencies, in CI.
