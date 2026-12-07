# Testing Report — Dulan One 2.0

**Date:** 2026-12-07 · **Environment:** Linux build sandbox, Node.js 22, no package registry access, no MySQL server.

This report separates what was **executed** from what was **written but not executed**. Nothing in the second group should be read as passing.

## 1. Executed — results

| Suite | Command | Tests | Result |
|---|---|---:|---|
| Domain logic (`packages/domain`) | `npm run test -w @dulan/domain` | 24 | **24 passed, 0 failed** |
| Legacy migration (synthetic fixture) | `npm run test -w @dulan/legacy-migration` | 3 | **3 passed, 0 failed** |
| Backend security units | `npm run test:unit -w @dulan/backend` | 6 | **6 passed, 0 failed** |
| Domain type-check | `tsc --noEmit` in `packages/domain` | — | **No errors** |
| Legacy migration on the real dump | `migrate:legacy:rehearse` (SQLite, `--twice`) | 45 checks | **45 passed**, idempotency passed, 0 warnings (see DATABASE_VALIDATION_REPORT.md) |
| Schema generator | `prisma-to-sql.ts mysql` | relation validation | **Valid**; output identical to `database/schema.sql` and the init migration |
| Backend bundle | esbuild bundle of `server`, `seed`, `sample-data`, `worker` | — | **Builds without errors** (all imports resolve) |
| Frontend bundle | esbuild bundle of `src/main.tsx` (packages external) | — | **Builds without errors** (all internal imports and JSX resolve) |

### What the executed tests cover

- **Money:** exact parsing/formatting, PHP-compatible half-away-from-zero rounding, allocation without losing cents, currency conversion.
- **Accounting:** balanced double entry, invoice maths (quantity, discounts, VAT), invoice/receipt postings, outstanding balances ignoring voided receipts, reversals, P&L, payroll EPF/ETF with a balanced posting.
- **Time:** timer segments across pause/resume using server timestamps, overlap detection, Colombo-local dates, overtime, labour cost, availability/workload bands, timesheet locking.
- **Workflows:** default workflow definitions valid; permission enforcement on transitions; approval hash ignores ordering/schedule changes but changes when the caption changes.
- **RBAC:** default roles, scopes, record-level checks.
- **Projects:** weighted progress, template planning, dependency cycle detection, finance excluding labour expenses to avoid double counting.
- **Social:** deliverable suggestions, KPIs never invented when data is missing, publish guard refusing unapproved/changed content.
- **Approvals:** multi-stage progression, no self-approval, reasons required for rejection.
- **Sales helpers** and the **resource registry** (every reference points at a defined resource; schemas validate).
- **Security helpers:** TOTP against RFC 6238 vectors, AES-256-GCM round trip and tamper detection, upload magic-byte sniffing, filename/header injection, CSV formula-injection neutralisation, hashing helpers.
- **Migration:** SQL dump parsing edge cases, full transform+load+validate, and that the validator catches a lost receipt, an unbalanced journal and an orphaned foreign key.

## 2. Written but NOT executed

| Suite | Why not run | How to run |
|---|---|---|
| Backend API integration tests (`backend/src/tests/integration/api.test.ts`, 11 tests: bad credentials, refresh rotation/reuse, server-side permissions, record scopes, client isolation, SQL-like input, disguised uploads, invoice/receipt rules, timers, content approval gating, dashboard figures) | Need `npm install` and a MySQL test database | Set `TEST_DATABASE_URL` to an **empty** database (tests refuse names containing `dulanpro_dp1` or `prod`), then `npm run test -w @dulan/backend` |
| Frontend tests (`frontend/src/__tests__/navigation.test.ts`) | Needs `npm install` (vitest, jsdom) | `npm run test -w @dulan/frontend` |
| Full TypeScript type-check of backend and frontend | Type packages for Express, Prisma client, React etc. not installable here | `npm run typecheck` |
| Lint | ESLint not installable here | `npm run lint` |
| Prisma `validate` / `generate` / `migrate deploy` | Prisma CLI not installable; no MySQL | `npm run setup` |
| Migration into MySQL (`--target mysql --apply`) | No MySQL | See DATABASE_MIGRATION_GUIDE.md |
| Production builds (`vite build`, Docker images) | Dependencies not installable | `npm run build`, `docker compose build` |
| n8n workflow import/run | No n8n instance | automation/documentation/N8N_SETUP.md |
| Meta, Google, Anthropic, SMTP calls | No credentials; must not call live services from the build | Configure in Admin → Integrations, use "Test" |
| Browser/UI testing, accessibility audit, responsive checks | No browser run of the app was possible | Manual acceptance test (section 4) |
| Load/performance tests | Not run; no performance figures are claimed | — |

## 3. Known risk from not running the full toolchain

Bundling proves that modules resolve and the syntax compiles, but **not** that types are correct against the real Prisma client, Express and React type definitions. Expect a round of type and lint fixes on first `npm install && npm run typecheck`. Prisma schema validity was checked by the custom generator (relations, field types, indexes), not by Prisma itself.

## 4. Acceptance test checklist (to run on staging)

1. `npm run setup` on an empty MySQL; `npm run typecheck`, `npm run lint`, `npm test` all green.
2. Rehearse and apply the legacy migration; compare report to DATABASE_VALIDATION_REPORT.md.
3. Each legacy user signs in with their existing password.
4. Trial balance and receivables match the legacy system.
5. Lead → client → project (from template) → tasks → time entries → timesheet approval → project finance.
6. Social content through all 17 states with internal and client approval; edit caption after approval → approval revoked; schedule → manual publish reminder → confirm.
7. Invoice → public link → proof upload → review → receipt; PDF output.
8. Client portal user sees only their own client's data.
9. Light/dark theme, mobile width, keyboard navigation on the main pages.
10. Backup and restore with `npm run db:backup`.
