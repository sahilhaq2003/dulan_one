# Feature Migration Matrix

Status legend:
- **Built** — code written for backend + frontend; covered by executed unit tests where marked ✔T; not yet run end-to-end against MySQL (see TESTING_REPORT.md).
- **Partial** — usable core, named gaps listed.
- **Not built** — not in this release.
- **Data** — whether legacy data is migrated into it (validated in the real-dump rehearsal).

| # | Legacy feature | Legacy location | Dulan One 2.0 | Status | Data |
|---|---|---|---|---|---|
| 1 | Login, sessions, CSRF | `bootstrap.php`, `api.php` | JWT access token in memory + rotating refresh cookie, reuse detection, logout everywhere | Built ✔T | Users + bcrypt hashes kept |
| 2 | Remember-me devices | `remembered_devices` | Replaced by refresh-token sessions | Built | Not copied (by design) |
| 3 | Login throttling | `login_attempts` | Rate limiting + login throttling per account and IP | Built ✔T | Not copied (transient) |
| 4 | — | — | TOTP MFA, password reset by email link | Built ✔T | — |
| 5 | Roles (7) | `roles` | 20 roles, permission grants with scopes; legacy roles mapped | Built ✔T | Mapped |
| 6 | Settings | `settings` | Typed settings (company, bank, invoice terms, numbering) | Built | Yes |
| 7 | Audit trail | `audit` | `audit_logs` with before/after diff, admin viewer | Built | Yes (1,067) |
| 8 | Notifications + workflow alerts | `notifications`, `workflow_alerts` | In-app + email notifications with preferences and de-duplication, Socket.IO push | Built | Yes (2,232) |
| 9 | Chat | `chat_*165` | Threads, members, messages, reactions, edit, search, real-time typing | Built | Yes |
| 10 | Leads, pipeline | `records(type=leads)`, `pipeline167.js` | Leads, configurable pipeline stages, Kanban, activities timeline, conversion to client/project | Built | Yes (97) |
| 11 | Lead CSV import + de-dupe | `lead_import_*`, `contact_keys` | Upload → preview with duplicate flags → confirm | Built | Keys rebuilt |
| 12 | Proposals, demos | `records` | Proposals, quotations (from packages, with tax), demos | Built | Yes |
| 13 | Sales shifts / rates / commission | `sales_*166` | Attendance records, commission agreements, sales targets, calls, deals | Partial — commission payout statements not automated | Shifts → attendance (14) |
| 14 | Clients | `records(type=clients)` | Clients, contacts, social profiles, client workspace, portal users | Built | Yes |
| 15 | Service catalogue | `features`, `packages`, `industries`, catalogue PDF | Service categories, services, packages with item builder, industries | Partial — catalogue PDF brochure not rebuilt (invoice/quotation PDFs are) | Yes (46/28/12) |
| 16 | Subscriptions / recurring | — | Subscriptions (pause/resume/cancel), billing schedules | Built | Billing schedule (1) |
| 17 | Projects | `records(type=projects)` | Projects from templates, members, milestones, risks, change requests, checklist, finance view, close-out/handover | Built | Yes |
| 18 | Tasks + team boards | `tasks`, `board175/card175` | Tasks with workflow, assignees, dependencies (cycle check), comments, list/board/timeline (Gantt-style) views | Built ✔T | Yes (101) |
| 19 | Social plans | `social_plans` | Marketing plans, deliverables → generated content items | Built | Yes (1) |
| 20 | — | — | 17-state social content workflow, versions, internal + client approval with content hash, calendar, research tasks | Built ✔T | — |
| 21 | — | — | Publishing queue with idempotency keys; Meta (Facebook/Instagram) publishing | Partial — Meta code path written but never called against Meta; other networks manual | — |
| 22 | — | — | Ad campaigns, budgets, metrics entry, ads summary | Partial — metrics are entered manually; no ads-API import | — |
| 23 | — | — | AI content assist (Anthropic API direct or n8n workflow), generation log, apply to draft | Partial — never run against the live API or n8n | — |
| 24 | Employees | `records(type=employees)` | Employees, private HR data (separate permission), checklists, reviews, courses, policies | Built | Yes (6) |
| 25 | Departments | — | Departments (7 defaults) | Built | Seeded |
| 26 | — | — | Time tracking: timer, manual entries, corrections, weekly timesheets with approval, workload view, utilisation report | Built ✔T | — |
| 27 | — | — | Attendance clock-in/out, leave types/requests/balances, holidays | Built | Shifts → attendance |
| 28 | Chart of accounts, journals | `accounts`, `journals` | Double-entry ledger, reversal, period close | Built ✔T | Yes, balanced |
| 29 | Invoices + PDF + public link + payment proof | `invoices`, `invoice_links`, `payment_submissions`, `invoice.php` | Invoices with items/tax, PDF, expiring public link, proof upload + review, receipts, void | Built ✔T | Yes |
| 30 | Receipts | `receipts` | Receipts posting to ledger | Built ✔T | Yes |
| 31 | Cheques | `cheques` | Cheque register with status changes | Built | 0 rows in dump |
| 32 | Payroll | `payroll` | Payroll with EPF/ETF calculation, payslips, "my payslips" | Built ✔T | 0 rows in dump |
| 33 | Team payments / awards | `team_payments`, `team_awards` | Team fees + payment advices posting to ledger | Built | Yes (4/4) |
| 34 | Expenses, suppliers | `records(type=suppliers)` | Suppliers, expenses with payment | Built | Suppliers (7) |
| 35 | Payment emails | `payment_emails`, `scripts/send_payment_emails.php` | Email outbox + job queue | Built | Yes (6) |
| 36 | Company workspace / library | `company_*170`, `library_items` | Policies, library items, folders + files, record versions | Built | Yes |
| 37 | Documents / uploads | `documents`, `storage/private` | Private file storage (local or S3), signed download, per-entity files | Built | 60 records + copy tool (63 files verified) |
| 38 | Cron scripts | `scripts/*.php` | In-process job worker (or separate process), daily sweep | Built | — |
| 39 | Approval flows (implicit) | scattered | Approval centre: multi-stage policies per type (content, timesheet, leave, expense, discount, change request, payment proof, …) | Built ✔T | — |
| 40 | Dashboards | `experience.php` | Company dashboard + personal dashboard with customisable widgets | Built | — |
| 41 | Reports | various | 12 report definitions + client monthly report + 5 financial statements; CSV, Excel, PDF export | Built | — |
| 42 | Client portal | public invoice only | Portal: overview, content approval with comments, invoices + PDF | Built | — |
| 43 | — | — | Google Calendar event creation for meetings | Partial — OAuth flow written, never run against Google | — |
| 44 | PWA / offline page | `sw.js`, `manifest.json` | Not carried over | Not built | — |
| 45 | — | — | Productivity scoring of individuals | Not built (deliberately: would require inventing a scoring policy) | — |
| 46 | — | — | Light/dark theme, responsive layout | Built | — |
