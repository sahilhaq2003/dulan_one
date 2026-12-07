# Changelog

All notable changes to Dulan One are recorded here. Versions follow semantic versioning.

## [2.0.0-rc.1] — 2026-12-07

First release candidate of the rebuilt system. Not yet production-ready — see `KNOWN_LIMITATIONS.md`.

### Added
- New stack: React + TypeScript + Vite SPA, Node.js + Express + Prisma API, MySQL 8, Socket.IO, shared `@dulan/domain` package.
- Relational schema (129 models) replacing the legacy JSON `records` table; generated MySQL DDL and initial Prisma migration.
- Legacy migration tool with SQLite rehearsal, MySQL apply mode, idempotent upserts, `legacy_id_map`, 45 reconciliation checks and a markdown report; legacy file copy tool.
- RBAC with 20 roles, permission grants and record-level scopes; legacy roles mapped.
- Approval centre with multi-stage policies and per-type effects.
- Social media module: 17-state content workflow, versions, internal and client approval with content hash, calendar, research, plans → deliverables, publish queue with idempotency, Meta publishing path, manual publishing reminders, ad budgets/metrics, monthly client reports, AI drafting via Anthropic API or n8n.
- Project management: templates, tasks with workflow, dependencies, milestones, risks, change requests, checklist, timeline (Gantt-style) view, project finance, close-out.
- Time management: server-side timer, manual entries, corrections, weekly timesheets with approval, attendance, leave, workload, utilisation.
- Sales/CRM: pipeline Kanban, activities, lead import with duplicate detection, quotations, conversion, subscriptions, client workspace, portal users.
- Finance: double-entry ledger, invoices with PDF and public payment link, proof review, receipts, billing schedules, expenses, payroll (EPF/ETF), cheques, team fees, period close, financial statements.
- HR: employees with private data separation, departments, reviews, checklists, courses, policies, labour rates.
- Dashboards (company and personal, customisable widgets), 12 reports + client monthly report with CSV/Excel/PDF export, global search.
- Notifications with preferences and email outbox; real-time chat.
- Client portal: overview, content review and comments, invoices.
- Security: rotating refresh tokens with reuse detection, TOTP MFA, AES-256-GCM secret encryption, upload sniffing, CSP, rate limiting, audit log.
- Light/dark theme with the legacy brand palette.
- Docker Compose deployment, Windows-friendly setup/dev/backup scripts, documentation set.

### Changed (from legacy)
- Remember-me devices replaced by refresh-token sessions (users sign in once after migration with their existing passwords).
- Bank and company details moved from code to settings.
- Cron scripts replaced by a database-backed job worker.

### Removed
- PWA offline page and service worker (not carried over).
- Legacy catalogue brochure PDF (not yet rebuilt).
