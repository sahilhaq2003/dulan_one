# Administrator Guide

## First sign-in
1. After `npm run setup`, open the one-time link printed in the console (or sign in with `SEED_ADMIN_EMAIL` if you set a password).
2. Turn on two-factor authentication: avatar menu → **Security & password** → set up the authenticator app.
3. Go to **Administration → System Settings** and fill in company name, address, registration and tax numbers, bank details, invoice terms, EPF/ETF rates and document numbering. These appear on invoices and payslips.

## Users
**Administration → Users → New user.** Choose the role and department. The person receives a single-use link to set their own password — you never set or see it. Use *Send reset link* when someone is locked out; Deactivating a user ends all their sessions immediately and blocks sign-in.

Client portal users are invited from the client's page (**Invite to client portal**), not here.

## Roles and permissions
**Administration → Roles and Permissions.** Each role is a list of permissions, each with a scope:

| Scope | Meaning |
|---|---|
| All | Every record |
| Department | Records of the user's department |
| Team | Records of people the user manages |
| Assigned | Records the user is a member/assignee of (projects include their tasks, files, milestones) |
| Own | Records the user created or owns |

Change a copy of a default role rather than the default itself when experimenting. Every change is audit-logged.

## Workflows and approvals
- **Workflow Settings → Workflows:** states and allowed transitions for social content, tasks and projects, including which permission may perform each transition.
- **Workflow Settings → Approval policies:** stages for each approval type (social post, timesheet, leave, expense, discount, change request, milestone, payment proof, …). Each stage is decided by a role, a named user, the requester's manager or the client, with a due time.
- **Escalation rules** (Records → Escalation rules) notify managers when items are overdue.

## Integrations
**Administration → Integrations.** Everything is off until configured. Secrets are write-only and stored encrypted. Use **Test** after saving. Every external call appears under *Integration runs*.
- Email (SMTP) — set in `backend/.env`.
- Anthropic (AI drafts) or n8n — see `automation/documentation/N8N_SETUP.md`.
- Meta — connect each Facebook Page / Instagram Business account under Social accounts.
- Google Calendar — *Connect Google*.

## Monitoring
- **Audit Logs:** who did what, with before/after values.
- **Jobs** (System Settings → Jobs): background jobs; retry failed ones.
- Health: `/api/health/ready` for uptime monitoring.

## Backups
Run `npm run db:backup` daily and back up the storage folder. See the Deployment Guide.
