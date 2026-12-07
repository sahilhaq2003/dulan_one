# Database Migration Guide — Legacy Dulan One → Dulan One 2.0

The migration copies data from the legacy MySQL database (`dulanpro_dp1`) into a **new, separate** Dulan One 2.0 database. The legacy database is only read from an export file; it is never modified, so the legacy system keeps working until you switch over and can be returned to at any time.

## Safety rules built into the tool

- Reads a `.sql` export only; it never connects to the legacy database.
- Refuses to write to a MySQL target whose database name equals the legacy database named in the dump header (e.g. `dulanpro_dp1`).
- Writing to MySQL requires the explicit `--apply` flag; the default target is a throw-away SQLite rehearsal file.
- Upserts by primary key — re-running it updates rows instead of duplicating them (`--twice` proves this).
- Keeps legacy primary keys, reference numbers (e.g. invoice and journal numbers) and `created_at` timestamps.
- Keeps every bcrypt password hash unchanged. Users sign in with their existing passwords; hashes are re-hashed at the configured cost (`BCRYPT_COST`, default 12) transparently at their next successful login. No password is reset to a default.
- Writes `legacy_id_map` (legacy table + id → new table + id) for traceability.
- Produces a markdown validation report with 45 reconciliation checks; a failed check makes the command exit non-zero.

## What is migrated

See `DATABASE_VALIDATION_REPORT.md` for the row-by-row result on the supplied dump. Summary:

| Legacy | New |
|---|---|
| `users`, `roles`, `user_profiles` | `users` (hash kept), `roles` + `role_permissions` (legacy roles mapped to new roles), avatar files |
| `records` by type | `leads`, `clients` (+ contacts), `proposals`, `projects`, `tasks` (+ assignees), team boards/cards → projects/tasks, `employees` (+ private HR fields split into `employee_private`), `industries`, `services`, `service_packages` (+ items), `suppliers`, `library_items`, `message_templates`, `demos`, company profile → `settings` / `company_policies` |
| `accounts`, `journals`, `journal_lines`, `document_numbers` | `accounts`, `journals` (numbers kept), `journal_lines` |
| `invoices`, `invoice_details`, `receipts`, `invoice_links`, `payment_submissions` | `invoices` + `invoice_items`, `receipts`, links, submissions |
| `payroll`, `cheques`, `team_payments`, `team_awards` | `payslips`, `cheques`, `team_payments`, `team_fees` |
| `sales_shifts166`, `sales_rates166`, `commission_links` | `attendance_records`, `commission_agreements` |
| `company_*170` | `contracts`, `courses`, `record_versions`, `billing_schedules`, … |
| `documents` + `storage/private` | `files` + `folders` (file bytes copied separately, step 6) |
| `chat_*165` | `chat_threads`, `chat_members`, `chat_messages`, `chat_reactions` |
| `notifications`, `workflow_alerts`, `activities`, `audit` | `notifications` (alerts folded into de-dupe keys), `activities`, `audit_logs` |
| `payment_emails` | `email_outbox` |
| `social_plans` | `marketing_plans` + `plan_deliverables` |

Not copied (transient or derived, listed in the report with reasons): `login_attempts`, `remembered_devices`, `payment_limits`, `contact_keys`, `lead_import_*`, `company_events170`, `company_claims170`, `sales_items166`, `sales_statements166`, `workflow_alerts` (merged), `record_numbers` / `document_numbers` / `invoice_details` / `user_profiles` (merged).

## Step-by-step

### 1. Back up the legacy system (do not skip)

In cPanel → phpMyAdmin → `dulanpro_dp1` → Export → *Custom*: format SQL, include structure and data, "Add DROP TABLE" **off**. Save it somewhere private (not in this repository). Also download `dulan-one/storage/private/` (uploaded files) and `dulan-one/config.php` to a secure location.

Or from a shell with access:

```bash
mysqldump --single-transaction --routines --triggers -u <user> -p dulanpro_dp1 > dulanpro_dp1_backup.sql
```

Check the file opens and ends with `-- Dump completed`.

### 2. Rehearse into SQLite (no MySQL needed)

```bash
npm run migrate:legacy:rehearse -- --dump /secure/path/dulanpro_dp1_backup.sql --report rehearsal-report.md
```

Open `rehearsal-report.md`. Every row in "Reconciliation checks" must show ✅. Look at "Warnings". The rehearsal file `migration-rehearsal.sqlite` holds personal data — delete it when finished.

### 3. Create the new MySQL database

```sql
CREATE DATABASE dulan_one_v2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'dulan'@'%' IDENTIFIED BY '<strong password>';
GRANT ALL PRIVILEGES ON dulan_one_v2.* TO 'dulan'@'%';
```

Put the URL in `backend/.env` as `DATABASE_URL`, then:

```bash
npm run db:migrate          # applies backend/prisma/migrations (same DDL as database/schema.sql)
```

### 4. Migrate the data — before seeding

Run the legacy migration **before** `npm run db:seed`, so legacy IDs are not taken by seed rows:

```bash
npm run migrate:legacy -- --dump /secure/path/dulanpro_dp1_backup.sql --target mysql --apply --report DATABASE_VALIDATION_REPORT.production.md
```

`npm run setup` does steps 3–5 in the right order if you set `LEGACY_DUMP=/secure/path/file.sql` first.

### 5. Seed reference data

```bash
npm run db:seed
```

The seed only adds what is missing (permissions, default roles, workflows, approval policies, departments, content types, settings defaults). It does not create an admin when users already exist and never touches existing passwords.

### 6. Copy uploaded files

```bash
npm run migrate:legacy:files -- --from /secure/path/storage/private --to backend/storage
```

Read-only on the source. It reports how many file records now resolve to a file. (On the supplied archive all 63 file records resolved.)

### 7. Verify

- Read `DATABASE_VALIDATION_REPORT.production.md` — all checks ✅.
- Sign in as each user type (passwords unchanged).
- Compare: trial balance, outstanding invoices, lead count per stage, project/task counts against the legacy screens.
- Download a few migrated documents.

### 8. Switch over

Put the legacy system in read-only mode (or announce a freeze), take a final export, re-run step 4 with the final export (safe — upserts), re-run step 6, then point users to the new system.

## Rollback

| Situation | Action |
|---|---|
| Validation fails | Nothing to roll back — the legacy system was never touched. Fix and re-run, or drop and recreate `dulan_one_v2`. |
| Problem found after switch-over | Point users back to the legacy URL. Data entered only in 2.0 after switch-over must be re-keyed in the legacy system or exported from 2.0 reports. |
| Need to restore 2.0 to a point in time | `npm run db:backup` before each risky step; restore with `gunzip -c backups/<file>.sql.gz \| mysql -u <user> -p dulan_one_v2`. |

Keep the legacy database and files untouched for at least one full financial period after switch-over.

## Regenerating the schema

`backend/prisma/schema.prisma` is the single source of truth.

```bash
npm run db:sql     # regenerate database/schema.sql (also validates relations)
npm run db:migrate:dev -w @dulan/backend -- --name <change>   # new migration in development
```
