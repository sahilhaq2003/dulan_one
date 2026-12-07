# Existing System Audit — Dulan One (legacy PHP, `dp1`)

**Audited:** 2026-12-07 · **Source:** `DulanProgicielSystem.zip` (`dp1 (4).zip`, `dulan-one (3).zip`, `dulanpro_dp1 (12).sql`, dump generated 2026-12-06, MySQL 8.4.13)

This audit was carried out on the supplied archives only. The live site (dulanprogiciel.com / the production server) was **not** accessed, and the legacy database was only read from the export file, never connected to. Personal data seen during the audit is not reproduced here.

## 1. Codebase overview

| Part | Contents |
|---|---|
| `dp1/` (web root) | `index.php` (SPA shell), `api.php` (single JSON endpoint dispatcher), `invoice.php` (public invoice view), `assets/` (≈364 KB hand-written JS + CSS per feature, e.g. `sales166.js`, `team_boards175.js`, `company170.js`), PWA files (`manifest.json`, `sw.js`, `offline.html`), `.htaccess`, an `error_log` file |
| `dulan-one/` (outside web root) | `config.php` (database credentials and secrets), `app/` (≈472 KB PHP across ~45 feature files, each feature usually split into `xyz.php` + `xyz_routes.php`), `database/schema.php`, `app/upgrade.php` (in-place schema upgrades), `scripts/` (cron jobs: workflow processing, payment emails, "company170" cron), vendored PHPMailer, embedded invoice/catalogue fonts and templates, `storage/private` (73 uploaded files), `ACCOUNTING.md` |

Feature files carry release numbers in their names (`160`–`177`), showing the system grew by incremental patches. Code is dense (very long lines), with a small shared helper layer in `bootstrap.php` (`db`, `query`, `all`, `one`, `setting`, `audit`, `can`, `need`, `money`, `lkr`, `atomic`, …).

## 2. Architecture

- **Monolithic PHP 8.3** on shared cPanel hosting (CloudLinux `alt-php83`), Apache with `.htaccess`.
- **One API endpoint** (`api.php?action=…`) routing to handler functions; JSON in/out.
- **Front end:** vanilla JavaScript per feature, no build step, PWA shell with offline page.
- **Database access:** PDO with real prepared statements (`ATTR_EMULATE_PREPARES=false`) via helper functions.
- **Background work:** cron scripts under `scripts/`.
- **Files:** private storage folder outside the web root, served through PHP.
- **Generic record store:** a `records` table (`id, type, owner_id, data JSON, version, archived`) holds most business objects — leads (97), board cards (68), features/services (46), tasks (33), packages (28), industries (12), library items (12), suppliers (7), employees (6), proposals, message templates, projects, demos, company profile, clients, boards. This made adding modules fast but means no referential integrity, no typed columns and JSON-only querying.

## 3. Database (52 tables, 6,690 rows in the dump)

| Area | Tables (rows) |
|---|---|
| Core | `users` (5), `roles` (7), `settings` (22), `records` (318), `record_numbers` (134), `number_sequences` (8), `audit` (1,067), `activities` (112), `notifications` (2,232), `workflow_alerts` (2,214) |
| Accounting | `accounts` (45), `journals` (60), `journal_lines` (121), `document_numbers` (60), `documents` (60), `invoices` (3), `invoice_details` (3), `invoice_links`, `receipts` (2), `payment_submissions`, `payment_emails` (6), `payment_limits` (2), `payroll`, `cheques`, `cheque_files` |
| Sales | `sales_shifts166` (14), `sales_rates166` (1), `sales_calls166`, `sales_deals166`, `sales_items166`, `sales_proofs166`, `sales_statements166`, `contact_keys` (98), `lead_import_batches`, `lead_import_entries`, `commission_links` |
| Company / team | `company_entities170` (37), `company_versions170` (10), `company_events170` (2), `company_claims170`, `team_awards` (4), `team_payments` (4), `team_allocations`, `user_profiles` (2) |
| Chat | `chat_threads165` (1), `chat_members165` (2), `chat_messages165` (5), `chat_reactions165` (3), `chat_files165` |
| Social | `social_plans` (1) |
| Auth support | `login_attempts` (18), `remembered_devices` (7) |

Observations:
- **Accounting is sound.** All 60 journals balance; total debits = credits = 369,463.56 LKR. Money is stored in minor units (integers). Negative `documents.record_id` values mark journal attachments rather than record attachments.
- **Roles:** Admin, Developer, Finance, HR, Marketing Manager, Sales, Sales Manager.
- **Passwords:** 5 bcrypt hashes (`$2y$10$`) — compatible with Node bcrypt and kept as-is by the migration.
- **No foreign keys** between most tables; relationships live inside JSON (`records.data`).
- Several tables duplicate information for de-duplication or caching (`contact_keys`, `record_numbers`, `document_numbers`, `workflow_alerts`).

## 4. Features found

| Module | Legacy capability |
|---|---|
| Authentication | Password login, login-attempt throttling, remember-me devices, session regeneration, CSRF tokens |
| Users & roles | 7 roles with permission checks (`can`/`need`) |
| CRM / sales | Leads with pipeline stages, CSV lead import with duplicate detection, proposals, demos, sales shifts and rates (commission), sales statements |
| Service catalogue | Features/services, packages, industries, PDF catalogue generation with embedded fonts |
| Projects / boards | Projects, tasks, Kanban team boards (`board175`/`card175`) with import |
| Social media | Social/marketing plans (single plan in data) |
| Accounting | Chart of accounts, journals, invoices with PDF, public invoice links with payment-proof upload, receipts, cheques, payroll, team payments and awards, payment emails |
| Company workspace | Company profile, policies, library items, entity versions, events |
| Chat | Threads, members, messages, reactions, files |
| Notifications | In-app notifications and workflow alerts generated by cron |
| Audit | Audit trail of changes (1,067 rows) |

## 5. Security findings

| # | Finding | Severity | Handling in 2.0 |
|---|---|---|---|
| S1 | `config.php` holds database credentials in plain text | Medium | Secrets only in `.env` (never committed, not in the ZIP); integration secrets encrypted at rest (AES-256-GCM) |
| S2 | `error_log` inside the web root exposes absolute server paths and stack traces | Medium | Structured logging (pino) to stdout; no log files in the web root |
| S3 | Hardcoded hosting path (`/home/<account>/…`) and bank details embedded in invoice code | Low | Bank details and company details moved to settings; paths from configuration |
| S4 | Remember-me tokens stored for long-lived sessions | Low | Replaced by rotating refresh tokens with reuse detection and session revocation |
| S5 | No multi-factor authentication | Medium | TOTP MFA, optional per user (an organisation-wide "MFA required" policy is not yet implemented) |
| S6 | Permission checks are role-level only; no record-level scopes | Medium | Grants with scopes (all/department/team/assigned/own) enforced in queries |
| S7 | JSON blobs prevent integrity constraints | Medium | Typed relational schema with 190+ foreign keys |
| S8 | Positive: prepared statements, CSRF tokens, `HttpOnly`/`SameSite` cookies, CSP and X-Frame headers, `display_errors Off`, dot-files denied | — | Kept equivalents (helmet CSP, CORS allow-list, SameSite cookies, Zod validation, Prisma parameterised queries) |

## 6. Performance and maintainability

- Each new feature added a new numbered PHP/JS pair rather than extending shared modules; cross-module behaviour is spread across files.
- JSON-in-table storage forces full scans for filtering and reporting.
- No automated tests were found in the archives.
- No dependency manager (PHPMailer vendored), no build pipeline.

## 7. Data quality notes (counts only)

- All journals balanced; receivable ledger equals open invoice balances (15,000.00 LKR outstanding).
- `workflow_alerts` (2,214) are near-duplicates of `notifications` (2,232) and are folded into notification de-duplication keys.
- Several 2.0 modules (time tracking, leave, ad budgets, risks, change requests) have **no legacy data** — they start empty.

## 8. Things not verifiable from the archives

- The public website content and the company's full service list (site not reachable from the build environment). The 2.0 catalogue is seeded only from verified legacy records; no services were invented.
- Live integrations (no Meta, Google or AI integrations exist in the legacy code).
- Actual server configuration beyond what `.htaccess` and the error log reveal.
