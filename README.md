# Dulan One 2.0 — Enterprise Management System

Dulan One 2.0 is the rebuild of Dulan Progiciel (Pvt) Ltd's internal PHP system ("Dulan One" / `dp1`) as a typed, modular web application. It covers CRM and sales, the service catalogue and package builder, social media management (17-step content workflow, approvals, calendar, publishing queue, ad budgets, AI/n8n assist), project and task management, time tracking and timesheets, HR, double-entry finance (LKR by default), an approval centre, notifications and internal chat, reporting, and a client portal.

> **Status: release candidate for staging, not production-ready.** Domain logic, the legacy-data migration and the security unit tests were executed and pass. The application has not yet been installed, type-checked end to end, or run against MySQL in this build environment, because package installation was not available. Read `KNOWN_LIMITATIONS.md` and `docs/reports/TESTING_REPORT.md` before deploying.

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, shadcn-style UI primitives, React Router, TanStack Query, React Hook Form + Zod, Recharts, Lucide icons |
| Backend | Node.js 20/22, Express, TypeScript, Prisma ORM, Socket.IO, Zod |
| Database | MySQL 8 (InnoDB, utf8mb4) |
| Shared | `packages/domain` — money, accounting, payroll, workflows, RBAC, resource schemas used by both backend and frontend |
| Automation | Optional n8n workflow + Anthropic API (disabled unless configured) |

## Repository layout

```
backend/                 Express API, Prisma schema + migrations, jobs worker, seeds, tests
frontend/                React SPA
packages/domain/         Shared, framework-free business logic (unit tested)
database/
  schema.sql             Full MySQL DDL generated from the Prisma schema
  legacy-migration/      Legacy dump → Dulan One 2.0 migration tool + validation
automation/              n8n workflow and setup notes
scripts/                 setup, dev, backup, SQL generator, legacy file copy
docs/                    audits, architecture, database, API, security, testing, deployment, user guides
```

## Quick start (Windows, macOS or Linux)

Requirements: Node.js 20.11–22.x, npm 10+, MySQL 8.0/8.4 (or Docker Desktop).

```bash
npm install
npm run setup      # 1st run creates backend/.env with fresh secrets, then stops
# edit backend/.env: DATABASE_URL and SEED_ADMIN_EMAIL
npm run setup      # generates Prisma client, applies migrations, seeds reference data
npm run dev        # API http://localhost:4000, app http://localhost:5173
```

The seed creates the first administrator only if no users exist. If `SEED_ADMIN_PASSWORD` is empty, a one-time password-setup link is printed to the console.

Optional demo data (sanitized, fictional — never use on a database holding real data):

```bash
npm run db:sample
```

With Docker: `docker compose up -d --build` (see `docs/deployment/DEPLOYMENT_GUIDE.md`).

## Root commands

| Command | Purpose |
|---|---|
| `npm install` | Install all workspaces |
| `npm run setup` | Create `.env`, generate Prisma client, migrate, seed (and migrate legacy data first if `LEGACY_DUMP` is set) |
| `npm run dev` | API + web in watch mode |
| `npm run build` | Prisma generate, backend type-check + bundle, frontend type-check + build |
| `npm start` | Run the built API (serves `/api`; the web build is served by nginx or any static host) |
| `npm test` | All suites, including MySQL integration tests (needs `TEST_DATABASE_URL`) |
| `npm run test:offline` | Suites that need no database |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run db:migrate` / `db:seed` / `db:sample` / `db:backup` | Database operations |
| `npm run migrate:legacy:rehearse -- --dump <file.sql>` | Rehearse the legacy migration into SQLite with the full validation report |
| `npm run migrate:legacy -- --dump <file.sql> --target mysql --apply` | Migrate legacy data into the new MySQL database |
| `npm run migrate:legacy:files -- --from <legacy storage/private>` | Copy legacy uploaded files into the new storage |

## Migrating from the legacy system

Follow `docs/database/DATABASE_MIGRATION_GUIDE.md`. In short: back up the legacy database, export it, rehearse into SQLite, review the validation report, then apply to a **new** MySQL database. The tool refuses to write to the legacy database, keeps legacy IDs and reference numbers, keeps existing bcrypt password hashes (users keep their passwords), and is safe to re-run.

## Documentation

| Document | Path |
|---|---|
| Existing system audit | `docs/audits/EXISTING_SYSTEM_AUDIT.md` |
| Feature migration matrix | `docs/audits/FEATURE_MIGRATION_MATRIX.md` |
| System architecture | `docs/architecture/SYSTEM_ARCHITECTURE.md` |
| Database migration guide | `docs/database/DATABASE_MIGRATION_GUIDE.md` |
| Database validation report | `docs/database/DATABASE_VALIDATION_REPORT.md` |
| API documentation | `docs/api/API_DOCUMENTATION.md` |
| Security report | `docs/reports/SECURITY_REPORT.md` |
| Testing report | `docs/reports/TESTING_REPORT.md` |
| Development completion report | `docs/reports/DEVELOPMENT_COMPLETION_REPORT.md` |
| Deployment guide | `docs/deployment/DEPLOYMENT_GUIDE.md` |
| User guides | `docs/user-guides/` |
| Known limitations | `KNOWN_LIMITATIONS.md` |
| Changelog | `CHANGELOG.md` |

## What is not in this package

No `node_modules`, build output, legacy database dump, legacy `config.php`, uploaded legacy files, real credentials or personal data. The legacy data stays with the company and is migrated on your own infrastructure.
