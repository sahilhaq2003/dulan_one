# System Architecture — Dulan One 2.0

## 1. Overview

```
 Browser (React SPA) ──HTTPS──► nginx (static files, /api + /api/realtime proxy)
                                     │
                                     ▼
                          Node.js API (Express + Socket.IO)
                           │      │         │          │
                     Prisma ORM   Job worker  File storage  Integrations (optional)
                           │      (MySQL queue) (local/S3)   SMTP · Anthropic · n8n · Meta · Google
                           ▼
                        MySQL 8
```

A single API process serves REST and WebSocket traffic and, by default, runs the background job worker. For more load, set `JOBS_IN_PROCESS=false` and run `npm run jobs` as a separate process (any number of workers — jobs are claimed with `SELECT … FOR UPDATE SKIP LOCKED`).

## 2. Monorepo

| Workspace | Responsibility |
|---|---|
| `packages/domain` | Pure TypeScript business rules shared by API and SPA: money (integer minor units, PHP-compatible rounding), double-entry validation, payroll (EPF/ETF), time maths, workflow state machines (17-state social content, task, project), approval payload hashing, RBAC catalogue (permissions, 20 default roles, legacy role map, scope rules), project maths (dependency cycles, risk score, finance), sales calculations, catalogue IDs, and the resource registry (Zod schemas + UI metadata). No I/O. |
| `backend` | Express app, Prisma schema (129 models) and migrations, modules, job worker, seeds. Bundled with esbuild for production. |
| `frontend` | React SPA, lazy-loaded route modules, generic resource pages driven by the shared registry, bespoke pages for workflows. |
| `database/legacy-migration` | Parser for the legacy SQL dump, transformation to the new schema, SQLite/MySQL writers, 45 reconciliation checks. |

## 3. Backend modules

| Module | Mount | Responsibility |
|---|---|---|
| `auth` | `/api/auth` | Login, refresh rotation, logout, MFA, password change/forgot/reset, preferences, session revocation |
| `resources` | `/api/r/:resource`, `/api/lookup/:resource` | Generic CRUD for ~65 registered resources with Zod validation, scope filtering, audit, after-create hooks |
| `approvals` | `/api/approvals` | Approval requests, multi-stage decisions, comments; effect handlers per entity type |
| `files` | `/api/files` | Upload (type/size checked), list, download, delete; private storage |
| `projects` | `/api/projects`, `/api/tasks`, … | Projects from templates, overview/timeline/finance, task moves via workflow, dependencies, milestones, change requests, close-out |
| `time` | `/api/time/*` | Timer, entries, corrections, timesheets, attendance, leave, workload, summary |
| `social` | `/api/social/*` | Content items, versions, transitions, client decisions, scheduling, publish queue, calendar, plans, research, ads, reports, AI generation |
| `finance` | `/api/finance/*` | Journals, invoices (+PDF, public links), receipts, payment submissions, billing schedules, expenses, payroll, cheques, team fees, period close, financial reports |
| `crm` | `/api/sales/*`, `/api/clients/*`, `/api/packages/*` | Pipeline, lead stage moves, activities, conversion, quotations, package items, lead import, client workspace, portal users |
| `dashboard` | `/api/dashboard/*`, `/api/search` | Company and personal dashboards, widgets, global search |
| `reports` | `/api/reports/*` | Report registry with CSV/XLSX/PDF export |
| `comms` | `/api/notifications/*`, `/api/chat/*` | Notifications and preferences, chat |
| `admin` | `/api/admin/*` | Users, roles, settings, workflows, approval policies, integrations, audit log, jobs |
| `portal` | `/api/portal/*` | Client-only views: overview, content review, invoices |
| `public` | `/api/public/*`, `/api/integrations/*` | Token-based invoice view and proof upload, signed media for Meta, n8n callback (HMAC), Google OAuth callback, health checks |

Middleware order: helmet (CSP) → CORS allow-list → request logging → cookies → strict limiter on public/callback paths → public router → JSON body (1 MB) → auth limiter → general limiter + `authenticate` → per-module guards (`requirePermission`, `staffOnly`, portal guard) → routers → 404 → error handler (no stack traces to clients).

## 4. Authorisation model

- A **permission** is a string such as `projects.view` or `finance.invoices.manage`.
- A **role** holds grants: permission + **scope** (`all`, `department`, `team`, `assigned`, `own`).
- Every list/read query is narrowed by a Prisma `where` built from the user's scope for that resource (e.g. a project member with `assigned` scope sees only their projects and those projects' child records).
- **Client users** are always restricted to their own `clientId`, regardless of grants, and can reach only portal endpoints.
- Legacy roles map to new roles (Admin → super_admin, Developer → software_developer, Finance → finance_officer, HR → hr_officer, Marketing Manager → marketing_manager, Sales → sales_executive, Sales Manager → sales_manager).

## 5. Key flows

**Social content (17 states):** requested → research pending → research completed → concept → copywriting → design/video production → internal review ⇄ internal revision → internal approval → client review ⇄ client revision → client approved → ready to schedule → scheduled → published → performance monitoring → completed. Transitions, required permissions and approval gates are stored in the `workflows` tables and editable by admins. An approval stores a SHA-256 hash of the canonical approved payload (headline, caption, hashtags, CTA, platforms, asset files). Any later edit to those fields invalidates the approval and returns the item to internal revision; the publisher refuses to publish content whose hash no longer matches. Changing only the publish time does not invalidate approval.

**Publishing:** scheduling creates a publish job with an idempotency key; the worker publishes through Meta when an account is connected, otherwise the worker sends "manual post due" reminders to users with `social.publish`, who post it and confirm with the post URL. Unapproved content is never published.

**Approvals:** an approval policy per type defines ordered stages; each stage is decided by a role, a named user, the requester's manager or the client, with a due time in hours. Decisions advance or reject; on final approval an effect handler applies the change (e.g. timesheet locked, expense posted, change request applied to budget/dates).

**Finance:** every financial document posts a balanced journal in the same database transaction. Posted journals are immutable — corrections are reversals. Closed periods reject postings. Invoices, receipts and payroll use number sequences with legacy numbering preserved.

**Time → cost:** approved time entries × labour rate (from `labour_rates`, effective-dated) give labour cost estimates in project finance and client profitability reports. These are labelled "estimate" and are not posted to the ledger.

## 6. Data model

129 Prisma models, mapped to snake_case MySQL tables, `utf8mb4_unicode_ci`, InnoDB. Money: `DECIMAL(18,2)`; the domain layer converts to integer minor units for arithmetic. All timestamps stored in UTC; display timezone defaults to `Asia/Colombo`. Legacy IDs are kept as primary keys; `legacy_id_map` records every legacy→new mapping. `database/schema.sql` is generated from the Prisma schema by `scripts/prisma-to-sql.ts`, which also validates relations.

## 7. Frontend

- Route modules are lazy-loaded; navigation is filtered by the user's permissions.
- TanStack Query for server state; access token kept in memory only, refreshed via the HttpOnly cookie (multi-tab refresh races handled).
- Generic list/detail/form pages for registered resources; bespoke pages for pipeline, project workspace, task board, timeline, content workspace, calendar, approvals, timesheets, finance documents, dashboards, portal.
- Theme: light/dark with the legacy brand palette (navy `#111d34`, primary `#5369dc`, teal `#28a696`); theme set before first paint by `/theme-init.js` (keeps the CSP free of inline scripts).

## 8. Integrations (all optional, off by default)

| Integration | Purpose | Data minimisation |
|---|---|---|
| SMTP | Notifications, password reset, payment emails | — |
| Anthropic API | Content drafting assistance | Only content brief, brand notes and platform are sent; no payroll, HR or finance data |
| n8n | Alternative AI/automation path | HMAC-signed requests and callbacks |
| Meta Graph API | Publish approved posts to Facebook/Instagram | Tokens encrypted at rest; media served through short-lived signed URLs |
| Google Calendar | Create meeting events | OAuth tokens encrypted at rest |

Every external call is logged in `integration_runs` without secrets.
