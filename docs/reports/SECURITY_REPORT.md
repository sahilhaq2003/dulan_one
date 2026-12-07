# Security Report — Dulan One 2.0

Scope: design and code review of the 2.0 codebase, plus the legacy findings in `docs/audits/EXISTING_SYSTEM_AUDIT.md`. No penetration test or dependency audit (`npm audit`) has been run, because packages could not be installed in the build environment. Run `npm run audit:deps` and a penetration test before go-live.

## 1. Controls implemented

### Authentication and sessions
- Passwords: bcrypt (cost `BCRYPT_COST`, default 12). Legacy `$2y$` hashes are verified as-is and re-hashed at next login. No password is ever reset to a default; new users and seeded admins set their password through a single-use, expiring link.
- Password policy: minimum 12 characters; a password change revokes all existing refresh sessions.
- Access token: short-lived JWT (15 min) kept in memory only (not localStorage).
- Refresh token: random, stored hashed, HttpOnly + `SameSite=Strict` + `Secure` (production) cookie scoped to `/api/auth`; rotated on every use; reuse of a rotated token revokes the whole session family; `X-Requested-With: dulan-one` header required on refresh (CSRF defence in addition to SameSite).
- Optional TOTP MFA (RFC 6238, verified with test vectors); secret encrypted at rest.
- Login throttling per account and per IP (15-minute lockout); global rate limits per route group.
- "Sign out other devices".

### Authorisation
- Permission checks on every route on the server; the UI hiding things is only convenience.
- Record-level scopes compiled into database queries (all/department/team/assigned/own), including child records of projects.
- Client portal users are pinned to their own `clientId` and blocked from staff routers.
- Sensitive HR/finance fields redacted unless the caller holds the private permission.
- No self-approval in the approval centre; approvers must be the current stage's assignee or role.

### Input, output and data
- Zod validation for all request bodies and queries; Prisma parameterised queries (no string-built SQL).
- Uploads: size limit, magic-byte sniffing (extension/MIME not trusted), random storage names, private storage outside the web root, downloads re-check access to the parent record, `Content-Disposition` filenames sanitised.
- CSV/Excel exports neutralise formula injection (`=`, `+`, `-`, `@` prefixes).
- Error responses never include stack traces; structured logs with request IDs.
- Integration secrets and social/Google tokens encrypted with AES-256-GCM (`DATA_ENCRYPTION_KEY`); write-only in the admin UI; never sent to the frontend.
- Audit log for logins, permission/role changes, approvals, financial postings, exports, settings and integration changes.
- Financial integrity: balanced journals enforced in the domain layer and in the same transaction as the document; posted journals immutable (reversal only); closed periods reject postings.

### Transport and browser
- helmet: Content-Security-Policy without inline scripts (theme bootstrap moved to `/theme-init.js`), `frame-ancestors 'none'`, HSTS in production, `X-Content-Type-Options`, referrer policy.
- CORS allow-list from `APP_ORIGIN`, credentials only for listed origins.
- nginx config adds the same headers for static files.

### Integrations and AI
- All integrations disabled until configured; each call logged in `integration_runs` without secrets.
- n8n requests and callbacks signed with HMAC-SHA256 and compared in constant time.
- Meta media fetched via short-lived signed URLs; storage never public.
- AI prompts contain only the content brief, brand notes, platform and content type. No payroll, HR, financial or personal client data is sent. AI output is a draft: it never approves, schedules or publishes anything.
- Publishing refuses content whose current hash differs from the approved hash.

### Secrets and packaging
- `.env` is git-ignored and excluded from the distributable; `npm run setup` generates fresh `JWT_ACCESS_SECRET` and `DATA_ENCRYPTION_KEY`.
- The distributable ZIP contains no legacy dump, `config.php`, uploaded files, real credentials or personal data (verified by a scan before packaging — section 3).
- The migration tool refuses to write into the legacy database and never connects to it.

## 2. Residual risks and recommendations

| Risk | Recommendation |
|---|---|
| Dependencies not audited (no install possible) | `npm run audit:deps`; enable Dependabot/Renovate |
| No penetration test | External test before go-live, focusing on scope enforcement and portal isolation |
| MFA optional | Require MFA for admin and finance roles by policy (organisation-wide enforcement not yet built) |
| Rate limiter is in-memory per process | Use a shared store (Redis) if running more than one API instance |
| Local file storage on the app server | Back up the storage volume with the database; consider S3-compatible storage with encryption |
| Socket.IO auth uses the access token at connect time | Clients reconnect after token refresh (implemented in the SPA); revoked users drop at next reconnect, not instantly |
| Legacy password hashes are cost 10 until each user logs in | Acceptable; optionally force reset for dormant accounts |
| Personal data in the rehearsal SQLite file and validation reports from production runs | Delete rehearsal files after use; store production reports privately |

## 3. Pre-package scan

Before packaging, the tree was scanned for: private keys, `.env` files, the legacy dump, `config.php`, legacy storage files, email addresses and phone numbers outside documentation placeholders, and strings resembling API keys or passwords. Results are recorded in `DEVELOPMENT_COMPLETION_REPORT.md`.
