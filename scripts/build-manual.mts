/**
 * Generates the Dulan One 2.0 System Manual (HTML, printed to PDF by Edge).
 * Role permissions, menus, approval chains and workflow rules are read from the
 * application source so the manual matches the system exactly.
 *   npx tsx scripts/build-manual.mts . manual.html   (then print to PDF with Edge/Chrome)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, out] = process.argv.slice(2);
const domain = await import(pathToFileURL(path.join(repo, 'packages/domain/src/index.ts')).href);
const nav = await import(pathToFileURL(path.join(repo, 'frontend/src/routes/navigation.ts')).href);
const { DEFAULT_ROLES, PERMISSIONS, expandGrants, scopeFor, DEFAULT_POLICIES, APPROVAL_TYPES, SOCIAL_CONTENT_WORKFLOW, TASK_WORKFLOW } = domain;
const NAVIGATION = nav.NAVIGATION as { label: string; items: { label: string; permission?: string | string[] }[] }[];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const logo = `data:image/png;base64,${readFileSync(path.join(repo, 'frontend/public/logo-mark.png')).toString('base64')}`;
const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

type Scope = 'all' | 'department' | 'team' | 'assigned' | 'own';
const SCOPE_LABEL: Record<Scope, string> = { all: 'All records', department: 'Own department', team: 'Own team', assigned: 'Assigned only', own: 'Own records' };
const SCOPE_CLASS: Record<Scope, string> = { all: 's-all', department: 's-dept', team: 's-team', assigned: 's-asg', own: 's-own' };

interface RoleView { key: string; name: string; grants: { permission: string; scope: Scope }[]; principal: any }
const roles: RoleView[] = DEFAULT_ROLES.map((r: any) => {
  const grants = expandGrants(r);
  return { key: r.key, name: r.name, grants, principal: { id: -1, kind: r.key === 'client' ? 'CLIENT' : r.key === 'external_contractor' ? 'CONTRACTOR' : 'STAFF', grants } };
});
const scopeOf = (r: RoleView, perm: string): Scope | null => scopeFor(r.principal, perm);
const canNav = (r: RoleView, p?: string | string[]) => !p || (Array.isArray(p) ? p.some((x) => scopeOf(r, x)) : !!scopeOf(r, p));

// ---------------------------------------------------------------------------
// Hand-written role guidance (purpose, typical work, tips)
// ---------------------------------------------------------------------------
const ROLE_TEXT: Record<string, { who: string; purpose: string; day: string[]; tips?: string[] }> = {
  super_admin: {
    who: 'System owners and IT administrators.',
    purpose: 'Has every permission in the system, including creating other Super Administrators, editing roles, changing workflows and approval policies, configuring integrations and reading the audit log. A Super Administrator can also decide any approval stage when a reviewer is unavailable.',
    day: ['Create user accounts, assign roles and departments, and deactivate leavers (Administration → Users).', 'Keep System Settings current: company details, bank details, invoice terms, tax and EPF/ETF rates, document numbering.', 'Review Audit Logs and the Jobs list (System Settings → Jobs) for failures, and retry failed jobs.', 'Adjust roles and approval policies as the company changes; test changes on a copy of a role first.'],
    tips: ['Turn on two-factor authentication for every administrator account.', 'Keep at least two Super Administrators so the company is never locked out.', 'Only a Super Administrator can create or edit another Super Administrator.'],
  },
  director: {
    who: 'CEO, directors and owners.',
    purpose: 'Full visibility and control of every module (sales, projects, social media, time, finance, HR and administration). The only permissions not included are the client-side ones (client portal access and client review of content). Directors give the final approval on marketing budgets, purchase requests and commission agreements.',
    day: ['Open the Dashboard for company KPIs, including financial figures.', 'Work through the Approval Centre: marketing budgets, purchases (stage 2) and commission agreements wait for the Director.', 'Review Financial Reports (profit and loss, balance sheet, receivables ageing) and the Reports Centre.', 'Check project health and team workload.'],
  },
  operations_manager: {
    who: 'The person running day-to-day delivery across departments.',
    purpose: 'Manages clients, projects, project templates, risks and change requests company-wide; approves timesheets and leave; sees team workload, time reports and project finance; maintains the service catalogue and packages. Gives internal approval to scope change requests before they go to the client.',
    day: ['Review the Dashboard and Team Workload to balance work between people.', 'Approve change requests (stage 1), timesheets and leave in the Approval Centre.', 'Create projects from templates and keep templates up to date.', 'Monitor project risks, milestones and project finance; export reports for management.'],
  },
  department_manager: {
    who: 'Heads of a department (for example Design, Development or Content).',
    purpose: 'Sees projects, employees, time and workload for their own department, approves timesheets and leave for the department, and can complete and review tasks in the department’s projects.',
    day: ['Check Team Workload for the department and re-assign work if someone is overloaded.', 'Approve timesheets and leave requests from department staff.', 'Review tasks that are “In review” and mark them Done or send them back.', 'Use the Reports Centre for department time and delivery reports.'],
  },
  project_manager: {
    who: 'People who lead client projects.',
    purpose: 'Creates and runs projects: tasks, milestones, dependencies, risks and change requests, and project templates. Sees finance for projects they are assigned to, approves the timesheets of their own team, signs off milestones and reviews client deliverables before the client sees them.',
    day: ['Create a project from a template, set members, budget and dates.', 'Plan tasks on the Board and Timeline; set dependencies so blocked work is visible.', 'Review “In review” tasks and mark them Done.', 'Sign off milestones and deliverables (stage 1), then the client accepts them in the portal.', 'Approve your team’s timesheets; log risks and change requests.'],
  },
  marketing_manager: {
    who: 'Head of the social media / marketing team.',
    purpose: 'Owns the whole social media workspace: client onboarding, monthly plans, campaigns, research, content creation and internal approval, scheduling and publishing, ad budgets, client reports and AI drafts. Approves research findings and gives the first approval of every social post. Also manages proposals and the time of the marketing department.',
    day: ['Set up each client’s brand profile and monthly plan, then generate the month’s content items.', 'Approve research and review content in Internal review; approve or send back with comments.', 'Send internally approved content to the client and schedule client-approved posts.', 'Record ad budgets and results; produce monthly client reports.', 'Approve marketing department timesheets.'],
  },
  account_manager: {
    who: 'The main contact for a set of clients.',
    purpose: 'Looks after the clients assigned to them: client details, projects, social content (edit and internal approval), client reports, quotations and proposals.',
    day: ['Open My Workspace and the client pages of your assigned clients.', 'Move content through production and approve it internally before client review.', 'Prepare quotations and proposals; generate monthly client reports.', 'Follow up on items waiting in Client review.'],
  },
  sales_manager: {
    who: 'Head of sales.',
    purpose: 'Manages all leads (including CSV import and archiving), the sales pipeline, deals and conversion of won deals into clients and projects, sales calls and their review, targets and commissions, and quotations and proposals. Can see the time of their own team.',
    day: ['Review the Sales Pipeline and move stuck deals; record lost reasons.', 'Import new lead lists (duplicates are flagged before import).', 'Review sales calls logged by the team and set targets.', 'Convert won deals: creates the client, and optionally a project and subscription, in one step.'],
  },
  sales_executive: {
    who: 'Sales staff working leads.',
    purpose: 'Creates leads and works their own leads through the pipeline: logs calls and shifts, follow-ups, quotations and proposals for their own leads, and sees their own commission.',
    day: ['Open Leads and the Sales Pipeline; work the follow-ups due today.', 'Log every call, meeting and email on the lead.', 'Create quotations from service packages; discounts above the limit go for approval.', 'Ask the Sales Manager to convert won deals.'],
    tips: ['You see only the leads you own. Ask your Sales Manager if a lead should be re-assigned to you.'],
  },
  research_executive: {
    who: 'Researchers in the social media team.',
    purpose: 'Creates research for social content (audience, competitors, trends) and moves content from “Research pending” to “Research completed”. Can use AI drafts.',
    day: ['Pick up content items in Research pending.', 'Record findings under Research and attach sources; findings are approved by the Marketing Manager.', 'Mark research completed so copywriting can start.'],
  },
  graphic_designer: {
    who: 'Designers producing creatives.',
    purpose: 'Edits content items and moves them through production, uploads creatives as versions, and can use AI drafts.',
    day: ['Open Creative Studio and filter by items assigned to you in Design or video production.', 'Upload creatives as new versions (earlier versions are kept).', 'Move the item to Internal review when ready; fix items returned in Internal revision.'],
    tips: ['Editing headline, caption, hashtags, call to action, platforms or creatives after approval cancels the approval and sends the item back to Internal review.'],
  },
  content_creator: {
    who: 'Copywriters and content creators.',
    purpose: 'Creates new content items and edits them through concept, copywriting and production. Can use AI drafts.',
    day: ['Create content items or pick up generated ones from the monthly plan.', 'Write the headline, caption, hashtags and call to action; use AI drafts as a starting point.', 'Move the item to production or Internal review.'],
  },
  video_editor: {
    who: 'Video editors.',
    purpose: 'Edits content items and moves them through production, uploading video versions.',
    day: ['Pick up items in Design or video production.', 'Upload video versions and move the item to Internal review.'],
  },
  software_developer: {
    who: 'Developers working on client software projects.',
    purpose: 'Has the standard staff access: projects and tasks they are assigned to, time tracking, leave, expenses, documents, chat and the approval centre.',
    day: ['Open My Workspace for today’s tasks and start the timer on the task you work on.', 'Move tasks on the Board; comment and attach files on the task.', 'Submit your timesheet at the end of the week.'],
  },
  finance_officer: {
    who: 'Accountants and finance staff.',
    purpose: 'Runs the finance module: invoices, receipts and payment submissions, journals, expenses (final approval), cheques, payroll, team payments, period close and financial reports. Sees employee salary and bank details, labour rates and project finance. Gives the finance approval for expenses and reviews payments.',
    day: ['Create invoices and send payment links; review uploaded payment proofs under Payments → Submissions.', 'Record receipts received in other ways; register and update cheques.', 'Give final approval to expenses and mark them paid.', 'Run payroll monthly (EPF/ETF calculated automatically); close the period at month end.', 'Produce trial balance, P&L, balance sheet and receivables ageing.'],
    tips: ['Posted documents are never edited. Correct mistakes with Void or Reverse, which create reversing entries.'],
  },
  hr_officer: {
    who: 'Human resources staff.',
    purpose: 'Manages employees (including private details: salary, NIC, bank), departments, attendance and leave approval; sees team time and payroll (read-only); manages documents.',
    day: ['Add and update employee records and departments.', 'Approve leave and manage attendance records and work schedules.', 'Keep HR documents in Documents.'],
  },
  employee: {
    who: 'All staff without a more specific role.',
    purpose: 'The standard staff role: dashboard, own time tracking, leave requests, expenses, internal chat, documents, approval centre, and the projects, tasks and clients they are assigned to.',
    day: ['Check My Workspace for tasks and deadlines.', 'Track time with My Timer; submit the weekly timesheet.', 'Request leave and submit expenses with receipts.'],
  },
  intern: {
    who: 'Interns and trainees.',
    purpose: 'A reduced staff role: dashboard, own time, leave requests, chat, approval centre, and only the projects and tasks assigned to them. No expenses, documents, client or service catalogue access.',
    day: ['Work on assigned tasks and track time on them.', 'Submit your timesheet weekly; ask your supervisor in chat if blocked.'],
  },
  external_contractor: {
    who: 'Freelancers and outside contractors.',
    purpose: 'Minimal access: dashboard, own time tracking, approval centre, and only the projects and tasks they are assigned to. No chat, leave, documents or client data.',
    day: ['Open assigned tasks, track time against them and update their status.', 'Submit timesheets for approval.'],
  },
  client: {
    who: 'Contacts at client companies.',
    purpose: 'Uses the client portal only. Sees only their own company’s projects and milestones, social content waiting for their review, approvals and invoices. Client users are always limited to their own company, whatever their role says.',
    day: ['Review social posts in Client review: approve, or request changes with a comment.', 'Accept milestones, deliverables and scope changes that wait for client approval.', 'Download invoices and upload payment proof via the payment link.'],
  },
};

// ---------------------------------------------------------------------------
// Permission groups for role tables
// ---------------------------------------------------------------------------
const GROUPS: [string, (p: string) => boolean][] = [
  ['Dashboard', (p) => p.startsWith('dashboard.')],
  ['Sales & clients', (p) => /^(clients|leads|sales|quotations|proposals)\./.test(p)],
  ['Services', (p) => /^(services|packages)\./.test(p)],
  ['Projects', (p) => p.startsWith('projects.')],
  ['Social media', (p) => p.startsWith('social.')],
  ['Time & attendance', (p) => /^(time|attendance)\./.test(p)],
  ['Finance', (p) => p.startsWith('finance.')],
  ['People', (p) => /^(employees|departments|leave)\./.test(p)],
  ['Collaboration & reports', (p) => /^(documents|chat|approvals|reports)\./.test(p)],
  ['Administration', (p) => p.startsWith('admin.')],
  ['Client portal', (p) => p.startsWith('portal.')],
];
const ALL = Object.keys(PERMISSIONS);
// Permissions that only ever act on the user's own data: show "Yes" instead of a scope.
const PERSONAL = new Set(['dashboard.view', 'time.track', 'leave.request', 'finance.expenses.submit', 'chat.use', 'approvals.view', 'portal.access']);
const scopeBadge = (p: string, s: Scope) => PERSONAL.has(p) ? '<span class="scope s-own">Yes</span>' : `<span class="scope ${SCOPE_CLASS[s]}">${SCOPE_LABEL[s]}</span>`;

function permTable(r: RoleView): string {
  let rows = '';
  for (const [g, f] of GROUPS) {
    const perms = ALL.filter(f).map((p) => [p, scopeOf(r, p)] as const).filter(([, s]) => s);
    if (!perms.length) continue;
    rows += `<tr class="grp"><td colspan="2">${g}</td></tr>`;
    for (const [p, s] of perms) rows += `<tr><td>${esc((PERMISSIONS as any)[p])}</td><td>${scopeBadge(p, s!)}</td></tr>`;
  }
  return `<table class="perm"><thead><tr><th>Permission</th><th style="width:30%">Record scope</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function menuList(r: RoleView): string {
  if (r.key === 'client') return `<p class="menus"><b>Client portal:</b> Overview · Approvals · Notifications</p>`;
  return NAVIGATION.map((g) => {
    const items = g.items.filter((i) => canNav(r, i.permission)).map((i) => i.label);
    return items.length ? `<p class="menus"><b>${g.label}:</b> ${items.map(esc).join(' · ')}</p>` : '';
  }).join('');
}

function approvalDuties(r: RoleView): string[] {
  const out: string[] = [];
  for (const [type, stages] of Object.entries(DEFAULT_POLICIES) as [string, any[]][]) {
    for (const s of stages) {
      if (s.roleKey === r.key) out.push(`${(APPROVAL_TYPES as any)[type]}: stage ${s.position} of ${stages.length}, “${s.name}”`);
      if (s.useClient && r.key === 'client') out.push(`${(APPROVAL_TYPES as any)[type]}: stage ${s.position} of ${stages.length}, “${s.name}”${s.dueHours ? ` (due within ${s.dueHours} h)` : ''}`);
    }
  }
  if (r.key === 'super_admin') out.unshift('Can decide any stage of any approval request (administrator override).');
  const managers = ['director', 'operations_manager', 'department_manager', 'project_manager', 'marketing_manager', 'sales_manager', 'super_admin'];
  if (managers.includes(r.key)) out.push('As someone’s line manager: timesheets, leave, expenses (stage 1) and purchase requests (stage 1) of the people who report to you.');
  return out;
}

// ---------------------------------------------------------------------------
// Matrices
// ---------------------------------------------------------------------------
const staffRoles = roles;
const MATRIX_MODULES: [string, string][] = [
  ['Dashboard', 'dashboard.view'], ['Financial KPIs', 'dashboard.finance'], ['Leads', 'leads.view'], ['Pipeline', 'sales.pipeline.view'], ['Clients', 'clients.view'],
  ['Quotations', 'quotations.manage'], ['Projects', 'projects.view'], ['Tasks (edit)', 'projects.tasks.edit'], ['Social media', 'social.view'], ['Publish', 'social.publish'],
  ['Time', 'time.track'], ['Approve time', 'time.approve'], ['Finance', 'finance.view'], ['Payroll', 'finance.payroll.view'], ['Employees', 'employees.view'],
  ['Reports', 'reports.view'], ['Admin', 'admin.users'], ['Portal', 'portal.access'],
];
const ABBR: Record<Scope, string> = { all: 'A', department: 'D', team: 'T', assigned: 'S', own: 'O' };
function matrix(): string {
  const head = MATRIX_MODULES.map(([m]) => `<th class="rot"><div>${m}</div></th>`).join('');
  const body = staffRoles.map((r) => `<tr><td class="rn">${esc(r.name)}</td>${MATRIX_MODULES.map(([, p]) => { const s = scopeOf(r, p); return s && PERSONAL.has(p) ? `<td class="c s-own">✓</td>` : `<td class="c ${s ? SCOPE_CLASS[s] : ''}">${s ? ABBR[s] : ''}</td>`; }).join('')}</tr>`).join('');
  return `<table class="matrix"><thead><tr><th style="width:38mm"></th>${head}</tr></thead><tbody>${body}</tbody></table>
  <p class="legend"><span class="scope s-all">A</span> All records &nbsp; <span class="scope s-dept">D</span> Own department &nbsp; <span class="scope s-team">T</span> Own team &nbsp; <span class="scope s-asg">S</span> Assigned only &nbsp; <span class="scope s-own">O</span> Own records &nbsp; <span class="scope s-own">✓</span> Has access (personal) &nbsp; (blank = no access)</p>`;
}

function approvalTable(): string {
  const who = (s: any) => s.useClient ? 'The client (portal)' : s.useManager ? 'Requester’s line manager' : s.userId ? 'A named user' : roles.find((r) => r.key === s.roleKey)?.name ?? s.roleKey;
  return `<table><thead><tr><th>Approval type</th><th>Stages (in order)</th></tr></thead><tbody>${(Object.entries(DEFAULT_POLICIES) as [string, any[]][]).map(([t, st]) => `<tr><td><b>${(APPROVAL_TYPES as any)[t]}</b></td><td>${st.map((s) => `${s.position}. ${esc(s.name)}: <i>${esc(who(s))}</i>${s.dueHours ? ` (${s.dueHours} h)` : ''}`).join('<br>')}</td></tr>`).join('')}</tbody></table>`;
}

function rolesWith(perm: string): string {
  return roles.filter((r) => r.key !== 'super_admin' && r.key !== 'director' && scopeOf(r, perm)).map((r) => r.name).join(', ') || '—';
}
function socialTable(): string {
  const label = (k: string) => SOCIAL_CONTENT_WORKFLOW.states.find((s: any) => s.key === k)?.label ?? k;
  const rows = SOCIAL_CONTENT_WORKFLOW.transitions.map((t: any) => `<tr><td>${esc(label(t.from))}</td><td>${esc(label(t.to))}</td><td>${esc(rolesWith(t.permission))}${t.requiresComment ? ' <i>(comment required)</i>' : ''}</td></tr>`).join('');
  return `<table class="small"><thead><tr><th>From</th><th>To</th><th>Who can move it (besides Super Administrator and Director)</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function taskTable(): string {
  return `<table class="small"><thead><tr><th>From</th><th>To</th><th>Permission needed</th></tr></thead><tbody>${TASK_WORKFLOW.transitions.map((t: any) => `<tr><td>${esc(t.from)}</td><td>${esc(t.to)}</td><td>${t.permission === 'projects.tasks.complete' ? 'Complete and review tasks' : 'Create and edit tasks'}</td></tr>`).join('')}</tbody></table>`;
}

// ---------------------------------------------------------------------------
// Document
// ---------------------------------------------------------------------------
const chapters: { id: string; title: string; html: string; sub?: { id: string; title: string }[] }[] = [];
const ch = (id: string, title: string, html: string, sub?: { id: string; title: string }[]) => chapters.push({ id, title, html, sub });

ch('intro', 'Introduction', `
<p>Dulan One 2.0 is Dulan Progiciel (Pvt) Ltd’s company management system. One application covers sales and clients, projects and tasks, social media production, time and attendance, finance and payroll, people management and company administration, with a separate portal for clients.</p>
<p>This manual explains how to use every part of the system and, in Chapter 6, what each of the 20 roles can see and do. Your exact access depends on the role an administrator gave you; menus you do not have permission for are hidden, and the server refuses those actions anyway.</p>
<h3>Who should read what</h3>
<table><tbody>
<tr><td><b>Everyone</b></td><td>Chapters 2 (Getting started) and 3 (Key concepts), and your own role in Chapter 6.</td></tr>
<tr><td><b>Managers</b></td><td>Also Chapter 5 (Approvals and workflows).</td></tr>
<tr><td><b>Administrators</b></td><td>The whole manual, especially Chapter 4.9 (Administration) and Chapter 7 (Access matrix).</td></tr>
<tr><td><b>Clients</b></td><td>Chapter 4.10 (Client portal) and the Client role in Chapter 6.</td></tr>
</tbody></table>
<h3>System addresses</h3>
<table><tbody>
<tr><td>Web application</td><td><b>https://dulanone.com</b></td></tr>
<tr><td>API (used by the application)</td><td>https://api.dulanone.com</td></tr>
<tr><td>Supported browsers</td><td>Current Chrome, Edge, Firefox and Safari on desktop, tablet and phone.</td></tr>
</tbody></table>`);

ch('start', 'Getting started', `
<h3>2.1 Signing in</h3>
<ol><li>Open <b>https://dulanone.com</b>.</li><li>Enter your work email and password and select <b>Sign in</b>.</li><li>If two-factor authentication is on, enter the 6-digit code from your authenticator app.</li></ol>
<p>Users migrated from the previous system sign in with their <b>existing password</b>. New users receive a single-use link to set their own password; administrators never see or set passwords.</p>
<div class="note"><b>Forgot your password?</b> Select <i>Forgot password</i> on the sign-in page, or ask an administrator to send a reset link. After several wrong attempts an account is locked for a short time.</div>
<h3>2.2 Securing your account</h3>
<ul><li>Use a password of at least 12 characters.</li><li>Turn on two-factor authentication: avatar menu → <b>Security &amp; password</b> → set up the authenticator app (Google Authenticator, Microsoft Authenticator, Authy …).</li><li>Use <b>Sign out other devices</b> if you signed in on a shared computer.</li></ul>
<h3>2.3 The screen layout</h3>
<ul>
<li><b>Sidebar</b> (left): the menus your role can use, grouped into Overview, Sales and Clients, Projects, Social Media, Time Management, Finance, Company and Administration.</li>
<li><b>Top bar</b>: global search (clients, leads, projects, tasks, invoices …), the running timer, the notification bell, the light/dark theme switch and your avatar menu.</li>
<li><b>Main area</b>: lists with filters, search, sorting and export; select a row to open the record.</li>
</ul>
<h3>2.4 Working with lists and records</h3>
<ul><li>Use the search box and filters above a list; select a column header to sort.</li><li><b>New</b> opens a form; required fields are marked. Errors are shown next to the field.</li><li>Most records have tabs for activity, comments, files and history. Every change is recorded in the audit log.</li><li>Archive instead of delete: archived records disappear from lists but keep their history.</li></ul>
<h3>2.5 Notifications and chat</h3>
<p>The bell shows notifications (assignments, mentions, approvals, due dates). Choose which ones you also receive by email under <b>Notifications → Preferences</b>. <b>Internal Chat</b> provides direct, group and project conversations; type <code>@name</code> in comments to notify a colleague. Clients never see internal chat.</p>`);

ch('concepts', 'Key concepts', `
<h3>3.1 Roles and permissions</h3>
<p>Each user has one <b>role</b>. A role is a list of <b>permissions</b> (for example <i>View projects</i> or <i>Manage invoices</i>), and each permission has a <b>record scope</b> that decides which records it applies to:</p>
<table><thead><tr><th>Scope</th><th>Meaning</th></tr></thead><tbody>
<tr><td><span class="scope s-all">All records</span></td><td>Every record in the company.</td></tr>
<tr><td><span class="scope s-dept">Own department</span></td><td>Records belonging to the user’s department.</td></tr>
<tr><td><span class="scope s-team">Own team</span></td><td>Records of the people the user manages (direct reports).</td></tr>
<tr><td><span class="scope s-asg">Assigned only</span></td><td>Records the user is a member or assignee of. For projects this includes the project’s tasks, files and milestones.</td></tr>
<tr><td><span class="scope s-own">Own records</span></td><td>Records the user created or owns.</td></tr>
</tbody></table>
<p>The 20 default roles are described in Chapter 6. Administrators can change roles under <b>Administration → Roles and Permissions</b>; this manual describes the defaults.</p>
<h3>3.2 Approvals</h3>
<p>Requests such as leave, timesheets, expenses, social posts and scope changes go through an <b>approval policy</b> of one or more stages. Each stage is decided by a role, a named user, the requester’s line manager or the client. Everything waiting for you is in <b>Approval Centre → Inbox</b>. You can approve, reject or request changes (a reason is required for the last two). Nobody can approve their own request.</p>
<h3>3.3 Workflows</h3>
<p>Tasks and social content move through defined statuses. Each move needs a permission; for example only people who can <i>complete and review tasks</i> can mark a task Done. Details are in Chapter 5.</p>
<h3>3.4 Money and accounting rules</h3>
<ul><li>Amounts are in LKR unless a document states otherwise.</li><li>Every financial document posts a balanced double-entry journal automatically.</li><li>Posted documents are never edited: mistakes are corrected with <b>Void</b> or <b>Reverse</b>.</li><li>Closed periods reject new postings.</li></ul>`);

const MOD: { id: string; title: string; html: string }[] = [
  { id: 'm-overview', title: '4.1 Dashboard, My Workspace and Approval Centre', html: `
<p><b>Dashboard</b> shows company KPIs; financial KPIs appear only for roles with <i>See financial KPIs</i>. Select <b>Customise</b> to choose and order widgets.</p>
<p><b>My Workspace</b> shows your tasks due today and this week, your running timer, hours this week, items waiting for your approval and upcoming deadlines.</p>
<p><b>Approval Centre</b> lists requests waiting for you (Inbox) and your own requests. Open a request to see its stages, comments and the exact content being approved.</p>` },
  { id: 'm-sales', title: '4.2 Sales and clients', html: `
<h4>Leads</h4><ul><li><b>Leads → New lead</b>, or <b>Sales Pipeline → Import CSV</b> (columns: name, contact, phone, email, source, notes). The preview flags duplicates of existing leads and inside the file; only new rows are imported.</li><li>Open a lead to log calls, meetings, emails and notes, set the next follow-up and attach files.</li></ul>
<h4>Sales pipeline</h4><p>Drag leads between stages. Moving a lead to <i>Lost</i> asks for a reason, used in the <i>Lost deal reasons</i> report. Sales calls and shifts are logged against the lead; sales managers review them.</p>
<h4>Quotations and proposals</h4><p>Create a quotation from a service package or individual services. Tax is applied from the tax rates in settings. Discounts above the allowed limit go to the Approval Centre before the quotation can be sent.</p>
<h4>Converting a won deal</h4><p>On the lead, <b>Convert won deal</b> creates the client, and optionally a project (from a template) and a subscription to a package, in one step.</p>
<h4>Clients and meetings</h4><p>The client workspace shows contacts, subscriptions, projects, content in progress, invoices and balance (finance roles only), meetings, hours spent and files. Meetings can be added to Google Calendar if the integration is connected.</p>` },
  { id: 'm-projects', title: '4.3 Projects and tasks', html: `
<ul><li><b>All Projects</b>: create a project (optionally from a <b>Project Template</b>), set client, members, budget and dates. The project workspace has Overview, Tasks, Timeline, Milestones, Files, Risks, Change requests and Finance tabs.</li>
<li><b>Tasks</b>: switch between <i>List</i>, <i>Board</i> and <i>Timeline</i>. Open a task to comment, attach files, log time and see dependencies. A task blocked by another shows <i>Blocked by …</i> until that task is done.</li>
<li><b>Milestones</b> are signed off by the project manager and then accepted by the client in the portal.</li>
<li><b>Change requests</b> (scope, budget or dates) are approved internally and then by the client; on approval the change is applied to the project.</li>
<li><b>Risks and issues</b> are logged with probability and impact and feed the project risk score.</li>
<li><b>Project finance</b> shows budget, invoiced amounts and an estimated labour cost (approved hours × labour rate). Labour cost is an estimate and is not posted to the ledger.</li></ul>` },
  { id: 'm-social', title: '4.4 Social media', html: `
<h4>Setup per client</h4><ol><li><b>Client Accounts</b>: brand voice, audience, platforms, posting frequency, hashtags and restrictions.</li><li><b>Monthly Plans</b>: plan the month’s deliverables (for example 12 posts and 4 reels), then <i>Generate content items</i> to create one item per deliverable. <b>Campaigns</b> group related content.</li></ol>
<h4>Producing content</h4><p>Each item in <b>Creative Studio</b> has assignees (researcher, copywriter, designer, reviewer, account manager) and moves through 17 stages, described in Chapter 5.3. Upload creatives as <b>versions</b>; earlier versions are kept.</p>
<div class="note"><b>Approval is tied to the exact content.</b> If the headline, caption, hashtags, call to action, platforms or attached creatives change after approval, the approval is cancelled and the item returns to review. Changing only the publish time keeps the approval.</div>
<h4>Research and AI drafts</h4><p><b>Research</b> records findings, which the Marketing Manager approves. <b>AI drafts</b> (if enabled by an administrator) create draft captions and ideas from the brief and brand notes. AI output is always a draft: review, edit and <i>Apply</i> it. It never approves or publishes. No payroll, HR or financial data is sent to the AI service.</p>
<h4>Calendar and publishing</h4><ul><li><b>Content Calendar</b>: month, week, day and list views, filtered by client, platform or status.</li><li>Only client-approved content can be scheduled.</li><li><b>Posting Reminders</b> (publishing queue): connected Meta accounts publish automatically at the scheduled time. For other platforms you receive a <i>Manual post due</i> reminder: post it, then <i>Confirm</i> with the post URL. Failed jobs can be retried.</li></ul>
<h4>Ads and reports</h4><p><b>Advertising Budgets</b> records campaigns, budgets and results (spend, reach, impressions, clicks, leads), entered manually. <b>Analytics and Reports</b> produces monthly client reports with PDF, Excel and CSV export; missing data is shown as missing, never invented.</p>` },
  { id: 'm-time', title: '4.5 Time management', html: `
<ul><li><b>My Timer</b>: start a timer on a task or project. Only one timer runs at a time; the server keeps the time, so closing the browser does not lose it.</li>
<li><b>Manual entries</b>: add start and end times if you forgot the timer. Overlapping entries are rejected.</li>
<li><b>Timesheets</b>: review the week’s hours and <i>Submit</i>. Submitted time is locked; use <i>Request correction</i> to change it. Your line manager approves timesheets.</li>
<li><b>Attendance</b>: clock in and out and record breaks. HR manages attendance records and <b>Work Schedules</b>.</li>
<li><b>Leave</b>: request leave; it goes to your manager and your balance updates when approved.</li>
<li><b>Team Workload</b> and <b>Time Reports</b> (managers): hours, utilisation, billable percentage and on-time delivery.</li></ul>` },
  { id: 'm-finance', title: '4.6 Finance', html: `
<h4>Invoices and payments</h4><ol><li><b>Invoices → New invoice</b>: client, items (quantity, price, discount, tax), due date. Saving posts it to the ledger.</li><li><b>PDF</b> uses the company and bank details from System Settings.</li><li><b>Payment link</b>: an expiring public link where the client views the invoice and uploads payment proof.</li><li><b>Payments → Submissions</b>: <i>Accept</i> a proof to record the receipt, or <i>Reject</i> it to notify the client.</li><li><b>Record receipt</b> for payments received another way. A receipt cannot exceed the outstanding balance.</li></ol>
<h4>Billing schedules and subscriptions</h4><p>Billing schedules split a contract into instalments; subscriptions record recurring packages per client.</p>
<h4>Expenses, cheques and team payments</h4><ul><li>Staff submit expenses with receipts; the line manager and then Finance approve; Finance marks them paid.</li><li><b>Cheques</b>: register issued and received cheques and update their status (deposited, cleared, bounced).</li><li><b>Team Payments</b>: fees and payment advices for team members and contractors.</li></ul>
<h4>Payroll</h4><p><b>Payroll → Run payroll</b> for a month: basic salary, allowances, deductions, EPF (employee and employer) and ETF are calculated from the rates in settings. Review, then post and pay. Employees see their own payslips under <i>My payslips</i>.</p>
<h4>Accounting and reports</h4><ul><li><b>Accounting → New journal</b> for manual entries; debits must equal credits. <b>Reverse</b> a journal instead of deleting it.</li><li><b>Close period</b> at month end.</li><li><b>Financial Reports</b>: trial balance, profit and loss, balance sheet, receivables ageing and cash, all exportable to PDF, Excel and CSV.</li></ul>` },
  { id: 'm-company', title: '4.7 Company', html: `
<ul><li><b>Employees</b> and <b>Departments</b>: staff records. Salary, NIC and bank details are visible only to roles with <i>See salary, NIC &amp; bank details</i> (Finance Officer, HR Officer, Director, Super Administrator).</li>
<li><b>Service Catalogue</b> and <b>Service Packages</b>: the services the company sells, used in quotations, subscriptions and project templates.</li>
<li><b>Documents</b>: company documents with access control.</li>
<li><b>Internal Chat</b>: direct, group and project conversations.</li></ul>` },
  { id: 'm-reports', title: '4.8 Reports Centre', html: `
<p>The <b>Reports Centre</b> groups reports for projects, time, sales, social media and finance (revenue by month, expenses by account, client profitability, project cost, outstanding receivables …). Choose filters such as date range, client or department, then view on screen or export to <b>PDF, Excel or CSV</b> (export needs <i>Export reports</i>). Reports only show records your role can see.</p>` },
  { id: 'm-admin', title: '4.9 Administration', html: `
<ul><li><b>Users</b>: <i>New user</i> → choose role and department; the person receives a single-use link to set their password. <i>Send reset link</i> for locked-out users. <i>Deactivate</i> ends all sessions immediately and blocks sign-in. Client portal users are invited from the client’s page (<i>Invite to client portal</i>).</li>
<li><b>Roles and Permissions</b>: edit permissions and scopes per role. Change a copy of a default role when experimenting. Every change is audit-logged.</li>
<li><b>Workflow Settings</b>: statuses and allowed moves for social content and tasks, and the <b>approval policies</b> (stages per approval type). <b>Escalation rules</b> notify managers about overdue items.</li>
<li><b>Integrations</b>: email (SMTP), Anthropic AI / n8n, Meta (Facebook Pages and Instagram Business) and Google Calendar. All are off until configured; secrets are stored encrypted and are write-only. Use <i>Test</i> after saving; every external call is listed under <i>Integration runs</i>.</li>
<li><b>Audit Logs</b>: who did what and when, with before and after values.</li>
<li><b>System Settings</b>: company name and address, registration and tax numbers, bank details, invoice terms, EPF/ETF rates, document numbering, and the background <b>Jobs</b> list.</li></ul>` },
  { id: 'm-portal', title: '4.10 Client portal', html: `
<p>Client users sign in at the same address (https://dulanone.com) and see only their own company’s information:</p>
<ul><li><b>Overview</b>: projects and milestones, content in progress and invoices.</li><li><b>Approvals</b>: social posts waiting for review (approve, or request changes with comments), milestones, deliverables and scope changes waiting for acceptance.</li><li><b>Invoices</b> with PDF download, and payment proof upload through the payment link.</li><li><b>Notifications</b>.</li></ul>
<p>Clients never see internal chat, internal comments, other clients or any internal financial data.</p>` },
];
ch('modules', 'Module guide', MOD.map((m) => `<h3 id="${m.id}">${m.title}</h3>${m.html}`).join(''), MOD.map((m) => ({ id: m.id, title: m.title })));

ch('workflows', 'Approvals and workflows', `
<h3>5.1 Default approval chains</h3>
<p>The stages below are the defaults; administrators can change them under Workflow Settings. Requests move to the next stage only when the current one approves; a rejection or change request stops the request and notifies the requester.</p>
${approvalTable()}
<h3>5.2 Task workflow</h3>
<p>Statuses: To do → In progress → In review → Done, plus Blocked. Moves into or out of review and into Done need <i>Complete and review tasks</i>; the other moves need <i>Create and edit tasks</i>.</p>
${taskTable()}
<h3>5.3 Social content workflow (17 stages)</h3>
<p>Requested → Research pending → Research completed → Concept → Copywriting → Design or video production → Internal review (⇄ Internal revision) → Internal approval → Client review (⇄ Client revision) → Client approved → Ready to schedule → Scheduled → Published → Performance monitoring → Completed.</p>
${socialTable()}`);

const roleSubs = roles.map((r) => ({ id: `role-${r.key}`, title: r.name }));
ch('roles', 'Role guides', `<p>This chapter describes each of the 20 default roles: who it is for, what it is for, the menus it shows, its typical tasks, the approvals it decides and its full list of permissions with record scopes. Every role except Intern, External Contractor and Client includes the <b>standard staff access</b>: dashboard, own time tracking, leave requests, expense claims, internal chat, documents, the approval centre, the service catalogue, and the projects, tasks and clients the person is assigned to.</p>` +
  roles.map((r, i) => {
    const t = ROLE_TEXT[r.key];
    const duties = approvalDuties(r);
    return `<section class="role" id="role-${r.key}">
  <div class="rolehead"><span class="num">6.${i + 1}</span><h3>${esc(r.name)}</h3></div>
  <p class="who"><b>For:</b> ${esc(t.who)}</p>
  <p>${esc(t.purpose)}</p>
  <h4>Menus you will see</h4>${menuList(r)}
  <h4>Typical work</h4><ul>${t.day.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
  ${duties.length ? `<h4>Approvals you decide</h4><ul>${duties.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
  ${t.tips ? `<div class="note">${t.tips.map(esc).join('<br>')}</div>` : ''}
  <h4>Permissions</h4>${r.key === 'super_admin' ? '<p><b>All permissions, all records</b>, including creating other Super Administrators and overriding any approval stage.</p>' : permTable(r)}
</section>`;
  }).join(''), roleSubs);

ch('matrix', 'Role access matrix', `<p>A one-page overview of which roles can use the main areas of the system, and with which record scope. See Chapter 6 for the complete list per role.</p>${matrix()}`);

ch('faq', 'Troubleshooting and FAQ', `
<table><tbody>
<tr><td><b>I can’t see a menu a colleague has.</b></td><td>Menus follow your role. Ask an administrator if your role should include it.</td></tr>
<tr><td><b>“You are not a reviewer for this stage.”</b></td><td>The request is waiting for another role or person at its current stage. Check its stages in the Approval Centre.</td></tr>
<tr><td><b>“You cannot approve your own request.”</b></td><td>Requests are always decided by someone else.</td></tr>
<tr><td><b>My social post went back to Internal review.</b></td><td>Approved content (headline, caption, hashtags, call to action, platforms or creatives) was edited, which cancels the approval. Changing only the publish time keeps it.</td></tr>
<tr><td><b>I can’t change a submitted timesheet.</b></td><td>Submitted time is locked. Use <i>Request correction</i>.</td></tr>
<tr><td><b>I can’t edit a posted invoice or journal.</b></td><td>Posted documents are permanent. Void the invoice or reverse the journal, then create a correct one.</td></tr>
<tr><td><b>A posting date is rejected.</b></td><td>The financial period is closed. Ask Finance.</td></tr>
<tr><td><b>My account is locked.</b></td><td>Wait a few minutes, or ask an administrator for a reset link.</td></tr>
<tr><td><b>The page keeps loading or shows a security warning.</b></td><td>Check your internet connection and reload. If it continues, report it to the system administrator with the time and what you were doing.</td></tr>
</tbody></table>
<h3>Getting help</h3><p>Contact your system administrator (Super Administrator) for access, passwords and roles, and your manager for approvals.</p>`);

ch('appendix', 'Appendix: permission catalogue', `<p>All ${ALL.length} permissions in the system, with the roles that have them by default.</p><table class="small"><thead><tr><th style="width:34%">Permission</th><th>Default roles (besides Super Administrator)</th></tr></thead><tbody>${ALL.map((p) => `<tr><td>${esc((PERMISSIONS as any)[p])}<br><code>${p}</code></td><td>${esc(roles.filter((r) => r.key !== 'super_admin' && scopeOf(r, p)).map((r) => { const s = scopeOf(r, p)!; return s === 'all' || PERSONAL.has(p) ? r.name : `${r.name} (${SCOPE_LABEL[s].toLowerCase()})`; }).join(', ') || '—')}</td></tr>`).join('')}</tbody></table>`);

const toc = chapters.map((c, i) => `<li><a href="#${c.id}"><span>${i + 1}. ${esc(c.title)}</span></a>${c.sub ? `<ul>${c.sub.map((s) => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join('')}</ul>` : ''}</li>`).join('');

const css = `
@page { size: A4; margin: 18mm 16mm 18mm 16mm; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Inter, Arial, sans-serif; color: #1d2433; font-size: 10pt; line-height: 1.5; margin: 0; }
h1, h2, h3, h4 { color: #111d34; line-height: 1.25; }
h2.chapter { font-size: 22pt; margin: 0 0 6mm; padding-bottom: 3mm; border-bottom: 3px solid #5369dc; break-before: page; }
h2.chapter .n { color: #5369dc; margin-right: 4mm; }
h3 { font-size: 13pt; margin: 7mm 0 2mm; }
h4 { font-size: 10.5pt; margin: 4mm 0 1.5mm; color: #28a696; text-transform: uppercase; letter-spacing: .04em; }
p { margin: 0 0 2.5mm; }
ul, ol { margin: 0 0 3mm; padding-left: 6mm; } li { margin-bottom: 1mm; }
code { font-family: Consolas, monospace; font-size: 8.5pt; background: #eef1fb; padding: 0 1mm; border-radius: 2px; color: #3a4aa8; }
a { color: inherit; text-decoration: none; }
table { width: 100%; border-collapse: collapse; margin: 2mm 0 4mm; font-size: 9pt; page-break-inside: auto; }
tr { break-inside: avoid; }
th { background: #111d34; color: #fff; text-align: left; padding: 1.8mm 2.5mm; font-weight: 600; }
td { border-bottom: 1px solid #e3e7ef; padding: 1.6mm 2.5mm; vertical-align: top; }
table.small { font-size: 8.4pt; } table.small td { padding: 1.1mm 2mm; }
tr.grp td { background: #eef1fb; color: #111d34; font-weight: 700; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .04em; }
.note { background: #e9f7f5; border-left: 4px solid #28a696; padding: 2.5mm 3.5mm; margin: 3mm 0; border-radius: 2px; break-inside: avoid; }
.scope { display: inline-block; padding: .2mm 2mm; border-radius: 9px; font-size: 8pt; font-weight: 600; white-space: nowrap; }
.s-all { background: #dfe4fb; color: #2d3ea6; } .s-dept { background: #d9f2ee; color: #16695f; } .s-team { background: #fdebd2; color: #8a4b00; }
.s-asg { background: #ece3fb; color: #5b2ea6; } .s-own { background: #f1f2f5; color: #4a5468; }
/* cover */
.cover { height: 257mm; display: flex; flex-direction: column; justify-content: space-between; background: linear-gradient(160deg, #111d34 0%, #1d2d55 62%, #5369dc 140%); color: #fff; margin: -18mm -16mm 0; padding: 28mm 22mm 22mm; height: 297mm; break-after: page; }
.cover img { width: 26mm; height: 26mm; border-radius: 6mm; background: #fff; padding: 2.5mm; }
.cover h1 { color: #fff; font-size: 38pt; margin: 14mm 0 2mm; letter-spacing: -.01em; }
.cover .sub { font-size: 17pt; color: #c9d1f5; margin: 0; }
.cover .bar { width: 30mm; height: 2mm; background: #28a696; margin: 9mm 0; border-radius: 1mm; }
.cover .desc { font-size: 11pt; max-width: 135mm; color: #dfe4f7; }
.cover .meta { font-size: 9.5pt; color: #b6c0e6; border-top: 1px solid rgba(255,255,255,.2); padding-top: 5mm; display: flex; justify-content: space-between; }
/* toc */
.toc h2 { font-size: 22pt; border-bottom: 3px solid #5369dc; padding-bottom: 3mm; margin-top: 0; }
.toc ol { list-style: none; padding: 0; } .toc > ol > li { font-weight: 700; font-size: 11pt; margin: 3mm 0 1mm; color: #111d34; }
.toc ul { list-style: none; padding-left: 7mm; columns: 2; column-gap: 8mm; margin-top: 1mm; } .toc ul li { font-weight: 400; font-size: 9pt; color: #4a5468; margin: .4mm 0; }
/* roles */
section.role { break-before: page; }
section.role:first-of-type { break-before: auto; }
.rolehead { display: flex; align-items: center; gap: 3mm; background: #111d34; color: #fff; padding: 3mm 4mm; border-radius: 3px; border-left: 6px solid #28a696; margin-bottom: 3mm; }
.rolehead h3 { color: #fff; margin: 0; font-size: 15pt; } .rolehead .num { color: #9fb0f0; font-weight: 700; font-size: 12pt; }
.who { color: #4a5468; }
p.menus { margin: 0 0 1.2mm; font-size: 9pt; } p.menus b { color: #111d34; }
table.perm td:last-child { white-space: nowrap; }
/* matrix */
table.matrix { font-size: 8pt; table-layout: fixed; }
table.matrix th { background: #fff; color: #111d34; border-bottom: 2px solid #111d34; padding: 0; height: 30mm; vertical-align: bottom; }
th.rot div { writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; padding: 1.5mm 0; margin: 0 auto; font-weight: 600; }
table.matrix td.rn { width: 40mm; font-weight: 600; font-size: 8pt; padding: 1mm 1.5mm; }
table.matrix td.c { text-align: center; padding: 1mm 0; font-weight: 700; border-left: 1px solid #fff; }
.legend { font-size: 8.5pt; color: #4a5468; }
`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dulan One 2.0 — System Manual</title><style>${css}</style></head><body>
<div class="cover">
  <div><img src="${logo}" alt=""><h1>Dulan One 2.0</h1><p class="sub">Complete System Manual</p><div class="bar"></div>
  <p class="desc">How to use every module of the company management system, and a full guide to all 20 user roles: what each role sees, does, approves and can access.</p></div>
  <div class="meta"><span>Dulan Progiciel (Pvt) Ltd<br>https://dulanone.com</span><span style="text-align:right">Version 2.0<br>${today}</span></div>
</div>
<div class="toc"><h2>Contents</h2><ol>${toc}</ol></div>
${chapters.map((c, i) => `<h2 class="chapter" id="${c.id}"><span class="n">${i + 1}</span>${esc(c.title)}</h2>${c.html}`).join('\n')}
</body></html>`;

writeFileSync(out, html);
console.log(`Wrote ${out}: ${chapters.length} chapters, ${roles.length} roles, ${ALL.length} permissions`);
