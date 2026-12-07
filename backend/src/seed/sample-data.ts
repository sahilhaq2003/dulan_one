/**
 * SANITISED SAMPLE DATA for demos, training and testing — fictional companies
 * and people only. Never run against a database holding real company data:
 * the script refuses if any clients already exist.
 */
import { REFERENCE_PREFIXES, roleId, stageId, contentTypeId } from '@dulan/domain';
import { prisma } from '../lib/core.js';
import { nextNumber } from '../lib/services.js';
import { hashPassword } from '../modules/auth/router.js';
import { createProject } from '../modules/projects/service.js';
import { seed } from './seed.js';

async function main() {
  await seed();
  if (await prisma.client.count()) throw new Error('Clients already exist — sample data is only for empty demo databases.');
  const pw = await hashPassword('Sample-Only-Change-Me-1');
  const mk = (name: string, email: string, role: string, managerId?: number) => prisma.user.create({ data: { name, email, passwordHash: pw, roleId: roleId(role), managerId } });
  const director = await mk('Demo Director', 'director@example.test', 'director');
  const mm = await mk('Demo Marketing Manager', 'marketing@example.test', 'marketing_manager', director.id);
  const designer = await mk('Demo Designer', 'designer@example.test', 'graphic_designer', mm.id);
  const dev = await mk('Demo Developer', 'developer@example.test', 'software_developer', director.id);
  const fin = await mk('Demo Finance', 'finance@example.test', 'finance_officer', director.id);
  const marketing = await prisma.department.upsert({ where: { name: 'Marketing' }, create: { name: 'Marketing' }, update: {} });
  const software = await prisma.department.upsert({ where: { name: 'Software Development' }, create: { name: 'Software Development' }, update: {} });
  let n = 1;
  for (const [u, dept, type] of [[mm, marketing, 'FULL_TIME'], [designer, marketing, 'FULL_TIME'], [dev, software, 'FULL_TIME'], [fin, null, 'PART_TIME']] as const) {
    const e = await prisma.employee.create({ data: { employeeNo: `DEMO-${String(n++).padStart(3, '0')}`, name: u.name, email: u.email, userId: u.id, departmentId: dept?.id, employmentType: type, designation: 'Demo role', startDate: new Date('2026-01-05T00:00:00Z') } });
    await prisma.workSchedule.create({ data: { employeeId: e.id, effectiveFrom: new Date('2026-01-01T00:00:00Z'), weekdays: [1, 2, 3, 4, 5], dailyMinutes: 480 } });
    await prisma.labourRate.create({ data: { employeeId: e.id, effectiveFrom: new Date('2026-01-01T00:00:00Z'), hourlyCost: '1500.00', billingRate: '3500.00' } });
  }
  await prisma.$transaction(async (tx) => {
    const client = await tx.client.create({ data: { referenceNo: await nextNumber(tx, 'client', REFERENCE_PREFIXES.client), name: 'Sample Beach Villas (Demo)', email: 'owner@sample-villas.example', status: 'Active', accountManagerId: mm.id, contacts: { create: { name: 'Sample Owner', email: 'owner@sample-villas.example', isPrimary: true, isApprover: true } } } });
    await tx.socialClientProfile.create({ data: { clientId: client.id, businessDescription: 'Fictional boutique villa used for demonstrations.', targetAudience: 'Couples and families planning beach holidays', status: 'Active' } });
    const tpl = await tx.projectTemplate.findUnique({ where: { name: 'Social media marketing' } });
    const project = await createProject(tx, { name: 'Sample Villas — Social media (demo)', projectType: 'social_media', clientId: client.id, managerId: mm.id, templateId: tpl?.id, contractValue: '50000', budget: '50000', memberIds: [designer.id] }, director.id);
    const plan = await tx.marketingPlan.create({ data: { clientId: client.id, projectId: project.id, month: new Date().toISOString().slice(0, 7), weeks: 4, status: 'Active', objectives: 'Grow direct booking enquiries (demo).' } });
    await tx.planDeliverable.createMany({ data: [{ planId: plan.id, contentTypeId: contentTypeId('static_post'), quantity: 12 }, { planId: plan.id, contentTypeId: contentTypeId('reel'), quantity: 4 }, { planId: plan.id, contentTypeId: contentTypeId('story'), quantity: 6 }, { planId: plan.id, contentTypeId: contentTypeId('poll'), quantity: 1 }, { planId: plan.id, contentTypeId: contentTypeId('monthly_report'), quantity: 1 }] });
    await tx.lead.create({ data: { referenceNo: await nextNumber(tx, 'lead', REFERENCE_PREFIXES.lead), name: 'Sample Fitness Studio (Demo)', contactPerson: 'Demo Contact', email: 'hello@sample-fitness.example', stageId: stageId('meeting'), budget: '120000', source: 'Website', ownerId: mm.id } });
  });
  console.log('Sample data created. Demo users share the password "Sample-Only-Change-Me-1" — demo databases only.');
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e.message); await prisma.$disconnect(); process.exit(1); });
