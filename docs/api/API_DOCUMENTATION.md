# API Documentation — Dulan One 2.0

Base URL: `https://<host>/api` (development: `http://localhost:4000/api`). JSON in and out unless noted. 174 route handlers in 16 modules.

## Conventions

**Authentication.** `POST /api/auth/login` returns `{ accessToken, user }` and sets an HttpOnly `refresh` cookie (path `/api/auth`, `SameSite=Strict`, `Secure` in production). Send `Authorization: Bearer <accessToken>` on every other call. When the access token expires (15 min default) call `POST /api/auth/refresh` with the cookie and header `X-Requested-With: dulan-one`. Refresh tokens rotate on every use; replaying an old one revokes the whole session family (a 15-second grace window allows parallel tabs and returns `409 REFRESH_RACE`).

**Authorisation.** Each route checks a permission (e.g. `finance.invoices.manage`) and narrows data by the caller's scope (`all` / `department` / `team` / `assigned` / `own`). Client-portal users are blocked from staff modules (`staffOnly` guards on social, chat, dashboard, search and other staff routers) and see only records of their own client through `/api/portal/*`, `/api/approvals`, `/api/notifications` and `/api/auth`.

**Errors.**

```json
{ "error": { "code": "VALIDATION", "message": "Some fields are invalid.", "details": { "fieldErrors": { "email": ["Invalid email"] } } } }
```

| Status | Code | Meaning |
|---|---|---|
| 400 | `BAD_REQUEST` | Malformed request |
| 401 | `UNAUTHENTICATED` | Missing/expired token |
| 403 | `FORBIDDEN` | Permission or scope denies it |
| 404 | `NOT_FOUND` | Missing or outside your scope |
| 409 | `DUPLICATE`, `IN_USE`, `CONFLICT`, `REFRESH_RACE` | Unique clash, record still referenced, stale version, refresh race |
| 413 | `TOO_LARGE` | Upload above the size limit |
| 422 | `VALIDATION`, `BUSINESS_RULE`, `UNPROCESSABLE` | Zod validation failed; domain rule refused (e.g. unbalanced journal, illegal workflow transition, closed period) |
| 429 | `RATE_LIMITED`, `TOO_MANY_ATTEMPTS` | Too many requests; login throttled for 15 minutes |

**Paging.** Lists accept `page` (default 1), `pageSize` (default 25, max 200), `q` (search), `sort`, `dir` and resource-specific filters; they return `{ data, total, page, pageSize, pages }`. Single objects return `{ data }`.

**Money.** Amounts are decimal strings in LKR (e.g. `"15000.00"`), never floats.

**Dates.** ISO 8601 in UTC; date-only fields `YYYY-MM-DD`.

**Exports.** Report endpoints accept `format=json|csv|xlsx|pdf`; non-JSON formats require `reports.export` and are audit-logged.

**Rate limits.** Public token/callback paths: 60/min per IP. `/api/auth/*`: 300 per 15 min per IP plus per-account and per-IP login throttling (15 minutes). Everything else: 600/min per IP.

**Real-time.** Socket.IO on the same origin at path `/api/realtime`, `auth: { token: <accessToken> }`. Server events: `notification`, `chat:message`, `chat:update`, `chat:reaction`, `chat:typing`. Client event: `chat:typing { threadId }`.

---

## Health and public endpoints (no login)

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Liveness |
| GET | `/health/ready` | Readiness (database reachable) |
| GET | `/public/invoices/:token` | View an invoice by expiring link token |
| POST | `/public/invoices/:token/proof` | Upload payment proof (multipart `file`, PDF/image) → payment submission for finance review |
| GET | `/public/media/:token` | Short-lived signed media URL (used by Meta to fetch approved assets) |
| POST | `/integrations/n8n/callback` | n8n result callback; body verified by HMAC-SHA256 header `X-Dulan-Signature` |
| GET | `/integrations/google/callback` | Google OAuth callback |
| GET | `/integrations/google/start` | Start Google OAuth (requires `admin.integrations`) |

## Auth — `/api/auth`

| Method | Path | Description |
|---|---|---|
| POST | `/login` | `{ email, password, otp? }` → `{ accessToken, user }`, or `{ mfaRequired: true }` |
| POST | `/refresh` | Rotate refresh cookie, new access token |
| POST | `/logout` | Revoke current session |
| GET | `/me` | Current user, role, effective grants, preferences |
| PUT | `/me/preferences` | Theme, language, timezone, dashboard and notification preferences |
| POST | `/password/change` | `{ currentPassword, newPassword }`; revokes other sessions |
| POST | `/password/forgot` | `{ email }` → emails a one-time link (always 200) |
| POST | `/password/reset` | `{ token, password }` |
| POST | `/mfa/setup` | Returns TOTP secret + otpauth URL |
| POST | `/mfa/enable` | `{ otp }` confirms and enables MFA |
| POST | `/mfa/disable` | `{ password }` |
| POST | `/sessions/revoke-others` | Sign out all other devices |

## Generic resources — `/api/r/:resource`

| Method | Path | Description |
|---|---|---|
| GET | `/r/:resource` | List (paging, search, filters by field name, `archived=true`) |
| GET | `/r/:resource/:id` | Read one |
| POST | `/r/:resource` | Create (validated with the shared Zod schema) |
| PATCH | `/r/:resource/:id` | Update (partial) |
| DELETE | `/r/:resource/:id` | Archive / soft-delete where defined, otherwise delete |
| GET | `/lookup/:resource?q=&ids=` | `{ id, label }` pairs for pickers |

Some resources are read-only here because they must be created through a business endpoint (invoices, journals, payslips, expenses, cheques, team fees/payments).

| Resource | View permission | Write permission |
|---|---|---|
| `users`, `roles` | `admin.users` / `admin.roles` | same (users are created via `/admin/users`) |
| `clients` | `clients.view` | `clients.create` / `clients.edit` / `clients.delete` |
| `client-contacts`, `client-social-profiles`, `contracts` | `clients.view` | `clients.edit` |
| `meetings` | `clients.view` | `clients.view` (delete: `clients.edit`) |
| `leads` | `leads.view` | `leads.create` / `leads.edit` / `leads.delete` |
| `pipeline-stages` | `sales.pipeline.view` | `admin.workflows` |
| `proposals` | `proposals.manage` | `proposals.manage` |
| `quotations` | `quotations.manage` | `quotations.manage` |
| `sales-deals` | `sales.pipeline.view` | `sales.deals.manage` |
| `sales-calls` | `sales.calls.log` | `sales.calls.log` (delete: `sales.calls.review`) |
| `sales-targets` | `sales.pipeline.view` | `sales.targets.manage` |
| `message-templates` | `leads.view` | `sales.deals.manage` |
| `industries`, `services`, `service-categories`, `demos` | `services.view` | `services.manage` |
| `packages`, `subscriptions` | `services.view` / `clients.view` | `packages.manage` |
| `tax-rates` | `services.view` | `admin.settings` |
| `projects` | `projects.view` | `projects.create` / `projects.edit` / `projects.delete` |
| `project-templates`, `project-template-tasks` | `projects.view` | `projects.templates.manage` |
| `milestones`, `project-checklist` | `projects.view` | `projects.edit` |
| `tasks` | `projects.view` | `projects.tasks.edit` |
| `project-risks` | `projects.view` | `projects.risks.manage` |
| `change-requests` | `projects.view` | `projects.changes.manage` |
| `social-profiles` | `social.view` | `social.clients.manage` |
| `marketing-plans`, `campaigns` | `social.view` | `social.plans.manage` |
| `content-types` | `social.view` | `admin.workflows` |
| `content-items` | `social.view` | `social.content.create` / `social.content.edit` |
| `research` | `social.view` | `social.research.edit` |
| `ad-campaigns`, `ad-metrics` | `social.view` | `social.ads.manage` |
| `social-accounts`, `prompt-templates` | `social.view` / `social.ai.use` | `admin.integrations` |
| `departments` | `employees.view` | `departments.manage` |
| `employees` | `employees.view` | `employees.manage` |
| `employee-private` | `employees.private` | `employees.private` |
| `employee-reviews`, `employee-checklist` | `employees.manage` | `employees.manage` |
| `work-schedules` | `time.view_team` | `attendance.manage` |
| `leave-types` | `leave.request` | `employees.manage` |
| `leave-requests` | `leave.request` | `leave.request` (own; approval through the approval centre) |
| `holidays` | `dashboard.view` | `attendance.manage` |
| `courses` | `documents.view` | `employees.manage` |
| `policies` | `documents.view` | `admin.settings` |
| `library-items`, `folders` | `documents.view` | `documents.manage` |
| `labour-rates` | `time.rates.manage` | `time.rates.manage` |
| `accounts` | `finance.view` | `finance.journals.post` |
| `suppliers` | `finance.view` | `finance.journals.post` |
| `invoices`, `journals` | `finance.view` | read-only (use `/finance/*`) |
| `expenses` | `finance.expenses.submit` | read-only (use `/finance/expenses`) |
| `cheques` | `finance.cheques.manage` | read-only (use `/finance/cheques`) |
| `payslips` | `finance.payroll.view` | read-only (use `/finance/payroll`) |
| `team-fees`, `team-payments` | `finance.team_payments.manage` | read-only (use `/finance/team-fees`) |
| `commission-agreements` | `finance.team_payments.manage` | same |
| `billing-schedules` | `finance.view` | `finance.invoices.manage` |
| `financial-periods` | `finance.view` | `finance.periods.close` |
| `escalation-rules` | `admin.workflows` | `admin.workflows` |

Sensitive fields (salary, bank, NIC, cost rates) are redacted unless the caller holds the corresponding private permission.

## Approvals — `/api/approvals`

| Method | Path | Description |
|---|---|---|
| GET | `/` | Requests awaiting me / raised by me / all (filter `box=inbox|mine|all`, `type`) |
| GET | `/:id` | Request with stages, decisions, comments and the entity snapshot |
| POST | `/:id/decision` | `{ decision: APPROVED|REJECTED|CHANGES_REQUESTED, comment? }` — only the current stage's approver |
| POST | `/:id/comments` | Add comment |
| POST | `/requests` | Raise a standalone request (e.g. discount, budget increase) |

## Files — `/api/files`

| Method | Path | Description |
|---|---|---|
| POST | `/` | Multipart `files[]` (≤10, size limit `MAX_UPLOAD_MB`, allow-listed MIME types checked by content) with `entityType`, `entityId`, `folderId?` |
| GET | `/` | List by `entityType`+`entityId` or `folderId` |
| GET | `/:id/download` | Stream file (access re-checked against the parent entity) |
| DELETE | `/:id` | Delete (owner or `documents.manage`) |

## Projects and tasks

| Method | Path | Description |
|---|---|---|
| POST | `/projects` | Create, optionally from a template (`templateId`) — generates tasks, milestones and checklist |
| GET | `/projects/:id/overview` | Progress, members, milestones, risks, open change requests |
| GET | `/projects/:id/timeline` | Tasks + milestones + dependencies for the Gantt-style view |
| GET | `/projects/:id/finance` | Contract value, budget, ledger costs, labour estimate, variance (`projects.finance.view`) |
| POST | `/projects/:id/close` | Close-out with handover checklist check |
| POST | `/tasks` | Create task |
| GET | `/tasks/:id/detail` | Task with comments, files, time, dependencies |
| POST | `/tasks/:id/move` | Workflow transition `{ toState }` |
| PUT | `/tasks/:id/assignees` | Replace assignees |
| POST | `/tasks/:id/dependencies` | `{ dependsOnId }` (rejects loops) |
| DELETE | `/tasks/:id/dependencies/:dep` | Remove dependency |
| POST | `/tasks/:id/comments` | Comment with @mentions |
| GET | `/tasks/mine` | My tasks |
| GET | `/tasks/board` | Board columns for a project or "my work" |
| POST | `/milestones/:id/complete` | Complete milestone; milestones marked `requiresApproval` go to internal/client approval first |
| POST | `/change-requests/:id/submit` | Submit for approval; on approval budget/dates are updated |

## Time and attendance — `/api/time`

| Method | Path | Description |
|---|---|---|
| GET | `/timer` | Running timer |
| POST | `/timer/start` | `{ taskId?, projectId?, description }` (stops any running timer) |
| POST | `/timer/:action` | `pause` / `resume` / `stop` |
| POST · GET | `/entries` | Manual entry · list (own; team with `time.view_team`) |
| PATCH · DELETE | `/entries/:id` | Edit/delete own unlocked entry |
| POST | `/entries/:id/corrections` | Request correction of a locked entry (approval) |
| GET | `/timesheets/current` | Current week's timesheet |
| POST | `/timesheets/:id/submit` | Submit for approval |
| GET | `/timesheets/review` | Timesheets awaiting my review |
| GET | `/attendance/today` · POST `/attendance/:action` · GET `/attendance` | Clock in/out, breaks, history |
| GET | `/workload` | Capacity vs assigned estimates per person |
| GET | `/reports/summary` | Hours, billable %, overtime by person/project |
| POST | `/leave` | Request leave (approval) |
| GET | `/leave/balances` | Leave balances |

## Social media — `/api/social`

| Method | Path | Description |
|---|---|---|
| POST | `/content` | Create content item |
| GET · PATCH | `/content/:id` | Read with versions/comments/approvals · edit (edits to approved fields invalidate approval) |
| PUT | `/content/:id/assignees` | Assign roles (copywriter, designer, …) |
| POST | `/content/:id/comments` | Internal comment |
| POST | `/content/:id/versions` | Upload a new creative version (multipart) |
| POST | `/content/:id/transition` | Workflow transition `{ toState, comment? }` |
| POST | `/content/:id/client-decision` | Client approve / request changes (portal) |
| POST | `/content/:id/schedule` | Schedule approved content per platform |
| POST | `/content/:id/research` | Create a research task |
| POST | `/research/:id/submit` | Submit research |
| GET | `/publish-queue` | Publish jobs |
| POST | `/publish-jobs/:id/:action` | `retry` / `cancel` / `confirm` (manual post done, with post URL) |
| GET | `/calendar` | Month/week/day/list data with filters |
| POST | `/plans/:id/deliverables` · `/plans/:id/generate` | Plan deliverables · generate content items for a month |
| GET | `/ads/summary` | Ad budget vs spend by campaign |
| POST | `/reports` | Create a monthly client report |
| POST | `/ai/generate` | AI draft (direct Anthropic or n8n) — content brief only |
| GET | `/ai/generations` | Generation log |
| POST | `/ai/generations/:id/retry` · `/apply` | Retry · apply to draft (never auto-approves) |

## Finance — `/api/finance`

| Method | Path | Description |
|---|---|---|
| POST | `/journals` | Manual journal (must balance; open period) |
| GET | `/journals/:id` | Journal with lines |
| POST | `/journals/:id/reverse` | Reversing journal |
| POST | `/invoices` | Create + post invoice |
| GET | `/invoices/:id` · `/invoices/:id/pdf` | Invoice · PDF |
| POST | `/invoices/:id/void` | Void (reversal) |
| POST | `/invoices/:id/receipts` | Record receipt |
| POST | `/receipts/:id/void` | Void receipt |
| POST | `/invoices/:id/link` · `/invoice-links/:id/revoke` | Create/revoke expiring public link |
| POST | `/payment-submissions/:id/review` | Accept (creates receipt) / reject proof |
| POST · GET | `/billing-schedules` · `/billing-schedules/:id` | Instalment schedules |
| POST | `/expenses` · `/expenses/:id/pay` | Submit expense (approval) · pay |
| POST | `/payroll` · `/payroll/:id/pay` | Run payroll (EPF/ETF) · pay |
| GET | `/payroll/mine` | My payslips |
| POST | `/cheques` · `/cheques/:id/status` | Cheque register |
| POST | `/team-fees` · `/team-fees/:id/pay` | Team fees and payment advices |
| POST | `/periods/close` | Close period |
| GET | `/reports/:report` | `trial-balance`, `profit-loss`, `balance-sheet`, `ar-aging`, `cash` (+ `format`) |
| GET | `/summary` | Finance dashboard figures |

## Sales, clients, catalogue

| Method | Path | Description |
|---|---|---|
| GET | `/sales/pipeline` | Kanban data by stage |
| POST | `/sales/leads/:id/stage` | Move stage (lost requires reason) |
| GET · POST | `/sales/leads/:id/activities` | Activity timeline · log call/meeting/email/note |
| POST | `/sales/leads/:id/convert` | Convert to client (+ optional project/subscription) |
| POST · GET | `/sales/quotations` · `/sales/quotations/:id` | Quotation from package/services (discount above limit → approval) |
| POST | `/sales/leads/import/preview` · `/confirm` | CSV import with duplicate detection |
| POST | `/subscriptions/:id/:action` | `pause` / `resume` / `cancel` |
| PUT | `/packages/:id/items` · GET `/packages/:id/full` | Package builder |
| GET | `/clients/:id/workspace` | 360° client view |
| POST | `/clients/:id/portal-users` | Invite a client portal user |

## Dashboard, search, reports

| Method | Path | Description |
|---|---|---|
| GET | `/dashboard/company` | Company KPIs (sections filtered by permission) |
| GET | `/dashboard/me` | Personal dashboard |
| GET · PUT | `/dashboard/widgets` | Widget layout |
| GET | `/search?q=` | Global search across permitted modules |
| GET | `/reports` | Reports available to me |
| GET | `/reports/:key` | `revenue`, `expenses`, `client-profitability`, `project-progress`, `project-cost`, `time-utilisation`, `sales-conversion`, `lost-reasons`, `social-performance`, `department-performance`, `package-performance`, `receivables`; params `from`, `to`, `clientId`, `projectId`, `departmentId`, `format` |
| GET | `/reports/client-monthly/:clientId/:month` | Client monthly report (`format`) |

## Notifications and chat

| Method | Path | Description |
|---|---|---|
| GET | `/notifications` | My notifications (`unread=true`) |
| POST | `/notifications/read` | `{ ids }` or `{ all: true }` |
| GET · PUT | `/notifications/preferences` | Per-type in-app/email preferences |
| GET · POST | `/chat/threads` | My threads · create direct/group/project thread |
| GET · POST | `/chat/threads/:id/messages` | Messages (cursor paging) · send |
| POST | `/chat/threads/:id/read` | Mark read |
| PATCH | `/chat/messages/:id` | Edit/delete own message |
| POST | `/chat/messages/:id/reactions` | Toggle reaction |
| GET | `/chat/search?q=` | Search my conversations |

## Client portal — `/api/portal`

| Method | Path | Description |
|---|---|---|
| GET | `/portal/overview` | Projects, content awaiting review, invoices for my client |
| GET | `/portal/content/:id` | Content for review (client-visible fields only) |
| POST | `/portal/content/:id/comments` | Client comment |
| GET | `/portal/invoices/:id/pdf` | Invoice PDF |

## Administration — `/api/admin`

| Method | Path | Permission | Description |
|---|---|---|---|
| POST · PATCH | `/admin/users` · `/admin/users/:id` | `admin.users` | Create/update users (invitation link, never a default password) |
| POST | `/admin/users/:id/reset-password` | `admin.users` | Send reset link |
| GET | `/admin/permissions` | `admin.roles` | Permission catalogue |
| GET · POST · PUT | `/admin/roles` · `/admin/roles/:id` | `admin.roles` | Roles and grants with scopes |
| GET · PUT | `/admin/settings` | `admin.settings` | Company, bank, invoice, numbering, security settings |
| GET · PUT | `/admin/workflows` · `/admin/workflows/:key` | `admin.workflows` | Workflow states/transitions |
| GET · PUT | `/admin/approval-policies` · `/:type` | `admin.workflows` | Approval stages per type |
| GET · PUT | `/admin/integrations` · `/:provider` | `admin.integrations` | Integration config (secrets write-only, encrypted) |
| POST | `/admin/integrations/:provider/test` | `admin.integrations` | Connectivity test |
| GET | `/admin/integration-runs` | `admin.integrations` | Integration call log |
| GET | `/admin/audit` | `admin.audit` | Audit log |
| GET · POST | `/admin/jobs` · `/admin/jobs/:id/retry` | `admin.settings` | Background jobs |
