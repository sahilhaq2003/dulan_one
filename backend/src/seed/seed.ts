/**
 * Idempotent reference-data seed. Safe to run repeatedly and safe to run after
 * the legacy migration (it uses the same deterministic IDs and upserts by key).
 * It never creates business records (clients, invoices, ...) and never sets a
 * default password: the first administrator receives a one-time setup link.
 */
import {
  DEFAULT_ROLES, expandGrants, DEFAULT_PIPELINE, DEFAULT_CONTENT_TYPES, DEFAULT_SERVICE_CATEGORIES, DEFAULT_DEPARTMENTS, DEFAULT_WORKFLOWS, DEFAULT_TEMPLATES,
} from '@dulan/domain';
import { env } from '../config/env.js';
import { prisma, logger } from '../lib/core.js';
import { hashPassword, createPasswordToken } from '../modules/auth/router.js';
import { seedSales } from './salesSeed.js';

const DEFAULT_SETTINGS: Record<string, string> = {
  'system.timezone': 'Asia/Colombo',
  'system.currency': 'LKR',
  'payroll.epfEmployeePct': '8',
  'payroll.epfEmployerPct': '12',
  'payroll.etfEmployerPct': '3',
  'tax.vatEnabled': '0',
  'tax.vatRate': '18',
  'finance.fiscalStartMonth': '4',
  'time.allowOverlappingEntries': 'false',
  'invoice.footer': 'Thank you for your business.',
};

const PROMPTS = [
  { key: 'caption_default', name: 'Social caption', purpose: 'caption', template: 'Write {{variants}} social media caption option(s) for the brief below. Match the brand language, include a clear call to action and suggest up to 8 relevant hashtags. Do not invent prices, offers or facts.\n\n{{context}}' },
  { key: 'concept_default', name: 'Creative concept', purpose: 'concept', template: 'Propose {{variants}} creative concept(s) (idea, visual direction, hook, format) for this content item, aligned with the approved research.\n\n{{context}}' },
  { key: 'script_default', name: 'Reel / video script', purpose: 'script', template: 'Write a 15–30 second reel script with scene-by-scene visuals, on-screen text and voice-over for this brief.\n\n{{context}}' },
  { key: 'design_prompt_default', name: 'Image-generation prompt', purpose: 'design_prompt', template: 'Write a detailed prompt for an external image-generation service to create the artwork for this post (composition, subject, style, brand colours, text overlay). You do not generate the image yourself.\n\n{{context}}' },
  { key: 'research_default', name: 'Research synthesis', purpose: 'research', template: 'Summarise audience insights, competitor angles and seasonal opportunities from the information provided. Flag anything that needs verification; do not fabricate sources.\n\n{{context}}' },
  { key: 'strategy_default', name: 'Monthly strategy', purpose: 'strategy', template: 'Draft a monthly social media strategy outline (objectives, content pillars, posting rhythm, campaign ideas, KPIs to track) for this client.\n\n{{context}}' },
];

export async function seed(): Promise<void> {
  for (const [i, r] of DEFAULT_ROLES.entries()) {
    const role = await prisma.role.upsert({ where: { key: r.key }, create: { id: i + 1, key: r.key, name: r.name, isSystem: true }, update: {} });
    // Only fill grants for roles that have none (admins' later edits are preserved).
    if (!(await prisma.rolePermission.count({ where: { roleId: role.id } }))) await prisma.rolePermission.createMany({ data: expandGrants(r).map((g) => ({ roleId: role.id, ...g })) });
  }
  for (const [i, s] of DEFAULT_PIPELINE.entries()) await prisma.pipelineStage.upsert({ where: { key: s.key }, create: { id: i + 1, key: s.key, name: s.name, position: i + 1, probability: s.probability, isWon: !!s.isWon, isLost: !!s.isLost }, update: {} });
  for (const [i, c] of DEFAULT_CONTENT_TYPES.entries()) await prisma.contentType.upsert({ where: { key: c.key }, create: { id: i + 1, key: c.key, name: c.name, defaultHours: String(c.hours) }, update: {} });
  for (const [i, n] of DEFAULT_SERVICE_CATEGORIES.entries()) await prisma.serviceCategory.upsert({ where: { name: n }, create: { id: i + 1, name: n, position: i + 1 }, update: {} });
  for (const [wi, w] of DEFAULT_WORKFLOWS.entries()) {
    const wf = await prisma.workflow.upsert({ where: { key: w.key }, create: { id: wi + 1, key: w.key, entityType: w.entityType, name: w.name, isDefault: true }, update: {} });
    if (!(await prisma.workflowState.count({ where: { workflowId: wf.id } }))) {
      await prisma.workflowState.createMany({ data: w.states.map((s, i) => ({ workflowId: wf.id, key: s.key, label: s.label, position: i + 1, category: s.category, isInitial: !!s.initial, isTerminal: !!s.terminal })) });
      await prisma.workflowTransition.createMany({ data: w.transitions.map((t) => ({ workflowId: wf.id, fromKey: t.from, toKey: t.to, permission: t.permission, requiresComment: !!t.requiresComment })) });
    }
  }
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) await prisma.setting.upsert({ where: { key: k }, create: { key: k, value: v }, update: {} });
  for (const p of PROMPTS) await prisma.promptTemplate.upsert({ where: { key: p.key }, create: p, update: {} });
  for (const name of ['Annual leave', 'Casual leave', 'Medical leave', 'No-pay leave']) await prisma.leaveType.upsert({ where: { name }, create: { name, annualDays: '0', paid: name !== 'No-pay leave' }, update: {} });

  // Departments from the specification, only for a brand-new installation (legacy departments are migrated instead).
  if (!(await prisma.department.count()) && !(await prisma.legacyIdMap.count())) for (const name of DEFAULT_DEPARTMENTS) await prisma.department.create({ data: { name } });

  // Project templates from the specification (editable afterwards).
  for (const t of DEFAULT_TEMPLATES) {
    if (await prisma.projectTemplate.findUnique({ where: { name: t.name } })) continue;
    const category = await prisma.serviceCategory.findFirst({ where: { name: { contains: t.category.split(' ')[0] } } });
    await prisma.projectTemplate.create({
      data: {
        name: t.name, projectType: t.projectType, serviceCategoryId: category?.id, description: `Default ${t.name.toLowerCase()} delivery template.`,
        tasks: { create: t.tasks.map((title, i) => ({ position: i + 1, title, phase: title, offsetDays: i * 2, durationDays: 2, estimatedHours: '4', weight: 1, isMilestone: t.milestones.includes(title), requiresApproval: /approval|acceptance|handover/i.test(title), dependsOn: i ? [i] : [] })) },
      },
    });
  }

  if (!(await prisma.user.count())) {
    if (!env.SEED_ADMIN_EMAIL) {
      logger.warn('No users exist. Set SEED_ADMIN_EMAIL and run `npm run db:seed` again to create the first administrator.');
    } else {
      const admin = await prisma.user.create({ data: { name: env.SEED_ADMIN_NAME, email: env.SEED_ADMIN_EMAIL.toLowerCase(), passwordHash: env.SEED_ADMIN_PASSWORD ? await hashPassword(env.SEED_ADMIN_PASSWORD) : '!', roleId: 1, kind: 'STAFF' } });
      if (!env.SEED_ADMIN_PASSWORD) {
        const link = await createPasswordToken(admin.id, admin.email, 'invite');
        console.log(`\nFirst administrator created (${admin.email}). Set the password here (valid 72 hours):\n${link}\n`);
      } else console.log(`\nFirst administrator created (${admin.email}). Remove SEED_ADMIN_PASSWORD from .env now.\n`);
    }
  }
  await seedSales();
  logger.info('Seed complete');
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  seed().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
}
