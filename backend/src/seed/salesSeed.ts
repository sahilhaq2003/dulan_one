/**
 * Idempotent, create-only seed for sales campaigns, Package A/B, trial
 * message templates and the sales training programme. Records that already
 * exist (matched by code / name / seed key) are left untouched so
 * management's edits are preserved on every deploy.
 */
import { GRANT_UPGRADES, ROLE_RESETS, DEFAULT_CONTENT_TYPES } from '@dulan/domain';
import { prisma, logger } from '../lib/core.js';
import { PACKAGES, TEMPLATES, TRAINING_PROGRAM, TRAINING_MODULES, ADD_ONS } from './salesContent.js';
import { HARDWARE_PACKAGES } from './hardwarePackages.js';

/**
 * Hardware social media, business system and website packages, linked to the Hardware campaign.
 * Runs once (setting flag) so packages management later deletes are not re-created on deploy.
 */
async function seedHardwarePackages(): Promise<void> {
  const key = 'seed.hardware_packages.v1';
  if (await prisma.setting.findUnique({ where: { key } })) return;
  const industry = await prisma.industry.findUnique({ where: { name: 'Hardware' } });
  const typeIds = new Set(DEFAULT_CONTENT_TYPES.map((c) => c.key));
  const campaign = (await prisma.salesCampaign.findUnique({ where: { code: 'HW-TOUR-2026' } }))
    ?? (await prisma.salesCampaign.findFirst({ where: { name: { contains: 'Hardware' }, status: { not: 'Archived' } }, orderBy: { createdAt: 'asc' } }));
  let position = campaign ? ((await prisma.campaignPackage.aggregate({ where: { campaignId: campaign.id }, _max: { position: true } }))._max.position ?? -1) + 1 : 0;
  let created = 0;
  for (const p of HARDWARE_PACKAGES) {
    const { deliverables, ...data } = p;
    const row = (await prisma.servicePackage.findUnique({ where: { code: p.code } })) ?? (created++, await prisma.servicePackage.create({
      data: { ...data, kind: 'standard', industryId: industry?.id ?? null, priceVersion: '2026-12-01', status: 'Published', deliverables: deliverables?.filter((d) => typeIds.has(d.contentTypeKey)) },
    }));
    if (campaign && !(await prisma.campaignPackage.findUnique({ where: { campaignId_packageId: { campaignId: campaign.id, packageId: row.id } } }))) {
      await prisma.campaignPackage.create({ data: { campaignId: campaign.id, packageId: row.id, position: position++ } });
    }
  }
  await prisma.setting.create({ data: { key, value: new Date().toISOString() } });
  logger.info({ created, campaign: campaign?.code ?? null }, 'Hardware packages seeded');
}

/** Tops up existing roles with permissions introduced after go-live (once per upgrade id). */
async function applyGrantUpgrades(): Promise<void> {
  for (const up of GRANT_UPGRADES) {
    const key = `seed.grants.${up.id}`;
    if (await prisma.setting.findUnique({ where: { key } })) continue;
    for (const [roleKey, grants] of Object.entries(up.grants)) {
      const role = await prisma.role.findUnique({ where: { key: roleKey } });
      if (!role) continue;
      for (const g of grants) {
        const [permission, scope] = Array.isArray(g) ? g : [g, 'all'];
        await prisma.rolePermission.upsert({ where: { roleId_permission: { roleId: role.id, permission } }, create: { roleId: role.id, permission, scope }, update: {} });
      }
    }
    await prisma.setting.create({ data: { key, value: new Date().toISOString() } });
    logger.info({ upgrade: up.id }, 'Role permissions topped up');
  }
}

/** One-time replacement of a role's grants (e.g. the focused Lead Research Executive role). */
async function applyRoleResets(): Promise<void> {
  for (const r of ROLE_RESETS) {
    const key = `seed.role_reset.${r.id}`;
    if (await prisma.setting.findUnique({ where: { key } })) continue;
    const role = await prisma.role.findUnique({ where: { key: r.role } });
    if (role) {
      await prisma.$transaction([
        prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
        prisma.rolePermission.createMany({ data: r.grants.map((g) => (Array.isArray(g) ? { roleId: role.id, permission: g[0], scope: g[1] } : { roleId: role.id, permission: g, scope: 'all' })) }),
        prisma.role.update({ where: { id: role.id }, data: { name: 'Lead Research Executive' } }),
      ]);
      logger.info({ role: r.role }, 'Role permissions replaced');
    }
    await prisma.setting.create({ data: { key, value: new Date().toISOString() } });
  }
}

export async function seedSales(): Promise<void> {
  await applyGrantUpgrades();
  await applyRoleResets();

  // Service category and industries used by the campaigns.
  const category = await prisma.serviceCategory.findFirst({ where: { name: 'Social media marketing' } });
  for (const name of ['Hardware', 'Tourism']) await prisma.industry.upsert({ where: { name }, create: { name }, update: {} });

  // Package A / Package B (create-only, matched by code).
  const typeIds = new Set(DEFAULT_CONTENT_TYPES.map((c) => c.key));
  const packageIds: Record<string, number> = {};
  for (const p of PACKAGES) {
    const existing = await prisma.servicePackage.findUnique({ where: { code: p.code } });
    const row = existing ?? await prisma.servicePackage.create({
      data: {
        code: p.code, name: p.name, kind: 'standard', serviceCategory: category?.name ?? 'Social media marketing', tier: p.tier, billingCycle: 'monthly', priceType: 'Fixed', price: p.price,
        features: p.features, idealFor: p.idealFor, exclusions: p.exclusions, terms: p.terms, priceVersion: '2026-12-01', status: 'Published',
        deliverables: p.deliverables.filter((d) => typeIds.has(d.contentTypeKey)),
      },
    });
    packageIds[p.code] = row.id;
  }

  // Message templates (create-only by name).
  for (const t of TEMPLATES) if (!(await prisma.messageTemplate.findFirst({ where: { name: t.name } }))) await prisma.messageTemplate.create({ data: t });

  // The two campaigns named in the specification (dates and capacity stay editable).
  const addOns = ADD_ONS.map(([n, f]) => `${n}: ${f}`).join('\n');
  const campaigns = [
    {
      code: 'TRIAL-14D', name: '14-Day Free Digital Marketing Trial', kind: 'trial', status: 'Active', startDate: new Date('2026-12-06T00:00:00Z'), endDate: null,
      industries: [], services: ['Social Media Management'], channels: ['Meta lead form', 'WhatsApp', 'Inbound phone'],
      objective: 'Convert screened Meta applicants into 14-day trial clients and then into paid Package A (or fallback Package B) clients.',
      offer: 'Facebook and Instagram only. 4 promotional posts + 2 reels, research, strategy and Meta ads management for 14 days. No service fee; client funds a minimum USD 20 advertising budget (USD 10/week × 2). No automatic renewal.',
      settings: { contact: { infoPackAfterDays: 1, callAfterInfoPackDays: 2 }, fallbackFinalCheckDays: 3, addOns },
      groups: { A: PACKAGES.filter((p) => p.group === 'A'), B: PACKAGES.filter((p) => p.group === 'B') },
    },
    {
      code: 'HW-TOUR-2026', name: 'Hardware & Tourism Acquisition', kind: 'industry', status: 'Active', startDate: new Date('2026-12-06T00:00:00Z'), endDate: new Date('2027-02-28T00:00:00Z'),
      industries: ['Hardware', 'Tourism'], services: ['Website Development', 'Business Systems & Custom Software', 'Social Media Management'], channels: ['Meta lead form', 'Outbound phone', 'Email', 'LinkedIn', 'WhatsApp'],
      objective: 'Win paid website, business system and social media clients in the hardware and tourism sectors through inbound Meta leads and approved outbound research.',
      offer: 'Website Development and Business Systems / Custom Software by approved proposal; Social Media Management Package A. Eligible businesses may also be offered the 14-day trial.',
      settings: { addOns }, groups: { A: PACKAGES.filter((p) => p.group === 'A') },
    },
  ];
  for (const c of campaigns) {
    if (await prisma.salesCampaign.findUnique({ where: { code: c.code } })) continue;
    const { groups, ...data } = c;
    const created = await prisma.salesCampaign.create({ data });
    let position = 0;
    for (const [group, list] of Object.entries(groups)) for (const p of list ?? []) await prisma.campaignPackage.create({ data: { campaignId: created.id, packageId: packageIds[p.code]!, offerGroup: group, position: position++ } });
  }

  await seedHardwarePackages();

  // Sales training programme.
  if (!(await prisma.trainingProgram.findUnique({ where: { seedKey: TRAINING_PROGRAM.seedKey } }))) {
    await prisma.trainingProgram.create({ data: { ...TRAINING_PROGRAM, modules: { create: TRAINING_MODULES.map((m) => ({ ...m, quiz: m.quiz ?? undefined })) } } });
  }
}
