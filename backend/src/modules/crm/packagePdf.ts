/**
 * Package brochure PDF (pdfkit): a client-ready summary of a service package
 * built from its saved details, company settings and the campaigns it is offered in.
 */
import PDFDocument from 'pdfkit';
import { DEFAULT_CONTENT_TYPES } from '@dulan/domain';
import { prisma, notFound } from '../../lib/core.js';
import { getSetting } from '../../lib/services.js';

const NAVY = '#0b1b3a';
const ACCENT = '#2563eb';
const INK = '#0f172a';
const MUTED = '#64748b';
const LINE = '#e2e8f0';
const SOFT = '#f1f5f9';

const money = (v: unknown) => Number(v ?? 0).toLocaleString('en-LK', { maximumFractionDigits: 0 });
const CYCLE: Record<string, string> = {
  'one-time': 'One-time charge', weekly: 'Per week', monthly: 'Per four-week cycle', quarterly: 'Per quarter', yearly: 'Per year',
};

export async function renderPackagePdf(id: number): Promise<{ pdf: Buffer; filename: string }> {
  const p = await prisma.servicePackage.findUnique({ where: { id }, include: { industry: { select: { name: true } } } });
  if (!p) throw notFound();
  const links = await prisma.campaignPackage.findMany({ where: { packageId: id, campaign: { status: { not: 'Archived' } } }, include: { campaign: { select: { name: true } } } });
  const company = {
    name: await getSetting('company.name', 'Dulan Progiciel'), tagline: await getSetting('company.tagline', 'Custom Software. Smarter Business.'),
    phone: await getSetting('company.phone', ''), email: await getSetting('company.email', ''), website: await getSetting('company.website', ''), address: await getSetting('company.address', ''),
  };
  return drawPackagePdf(p, links.map((l) => l.campaign.name), company);
}

export interface PackagePdfData {
  id: number; code: string | null; name: string; serviceCategory: string | null; tier: string | null; industry?: { name: string } | null;
  billingCycle: string; priceType: string; price: unknown; discount: unknown; promoLabel: string | null; validFrom: Date | null; validUntil: Date | null;
  priceVersion: string | null; idealFor: string | null; features: string | null; exclusions: string | null; terms: string | null; deliverables: unknown;
}
export interface CompanyInfo { name: string; tagline: string; phone: string; email: string; website: string; address: string }

/** Draws the brochure (no database access, so it can be rendered in tests). */
export async function drawPackagePdf(p: PackagePdfData, campaignNames: string[], company: CompanyInfo): Promise<{ pdf: Buffer; filename: string }> {
  const id = p.id;
  const links = campaignNames.map((name) => ({ campaign: { name } }));

  const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 62, left: 50, right: 50 }, bufferPages: true, info: { Title: `${p.name}${p.code ? ` (${p.code})` : ''}`, Author: company.name } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const W = doc.page.width, L = doc.page.margins.left, R = W - doc.page.margins.right, CW = R - L;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const ensure = (h: number) => { if (doc.y + h > bottom()) doc.addPage(); };

  // ---------------------------------------------------------------- header band
  const titleH = doc.font('Helvetica-Bold').fontSize(21).heightOfString(p.name, { width: CW, lineGap: 2 });
  const bandH = Math.max(150, 80 + titleH + 34);
  doc.rect(0, 0, W, bandH).fill(NAVY);
  doc.rect(0, bandH, W, 4).fill(ACCENT);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11).text(company.name.toUpperCase(), L, 34, { characterSpacing: 2, width: CW / 2 });
  doc.font('Helvetica').fontSize(8.5).fillColor('#cbd5e1').text(company.tagline, L, 50, { width: CW / 2 });
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#93c5fd').text('SERVICE PACKAGE', L + CW / 2, 34, { width: CW / 2, align: 'right', characterSpacing: 1.5 });
  if (p.code) doc.font('Helvetica').fontSize(8.5).fillColor('#cbd5e1').text(p.code, L + CW / 2, 50, { width: CW / 2, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(21).fillColor('#ffffff').text(p.name, L, 80, { width: CW, lineGap: 2 });
  const meta = [p.serviceCategory, p.tier, p.industry?.name].filter(Boolean).join('  ·  ');
  if (meta) doc.font('Helvetica').fontSize(9.5).fillColor('#cbd5e1').text(meta, L, doc.y + 4, { width: CW });

  // ---------------------------------------------------------------- price panel
  doc.y = bandH + 28;
  const panelY = doc.y;
  const promo = p.promoLabel?.trim();
  const net = Number(p.discount ?? 0) > 0 ? Number(p.price) - Number(p.discount) : null;
  const panelH = promo || net !== null ? 84 : 70;
  doc.roundedRect(L, panelY, CW, panelH, 8).fill(SOFT);
  doc.rect(L, panelY, 4, panelH).fill(ACCENT);
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text('INVESTMENT', L + 20, panelY + 14, { characterSpacing: 1.2 });
  const priceText = p.priceType === 'Custom quote' ? 'Custom quotation' : `${p.priceType === 'From' ? 'From ' : ''}LKR ${money(p.price)}`;
  doc.font('Helvetica-Bold').fontSize(22).fillColor(INK).text(priceText, L + 20, panelY + 28);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(CYCLE[p.billingCycle] ?? p.billingCycle, L + 20, panelY + 54);
  if (net !== null) doc.font('Helvetica-Bold').fontSize(9).fillColor('#15803d').text(`Discounted price: LKR ${money(net)}`, L + 20, panelY + 67);
  else if (promo) doc.font('Helvetica-Bold').fontSize(9).fillColor('#15803d').text(promo, L + 20, panelY + 67, { width: CW / 2 });
  // right side of panel: validity and campaigns
  const rx = L + CW / 2 + 10, rw = CW / 2 - 30;
  const side: [string, string][] = [];
  if (p.validFrom || p.validUntil) side.push(['Valid', [p.validFrom, p.validUntil].map((d) => (d ? d.toISOString().slice(0, 10) : '…')).join(' to ')]);
  if (p.priceVersion) side.push(['Price version', p.priceVersion]);
  if (links.length) side.push(['Offered in', links.map((l) => l.campaign.name).join(', ')]);
  let sy = panelY + 14;
  for (const [k, v] of side.slice(0, 3)) {
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(k.toUpperCase(), rx, sy, { width: rw, align: 'right', characterSpacing: 1 });
    doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(v, rx, sy + 10, { width: rw, align: 'right', height: 12, ellipsis: true });
    sy += 24;
  }
  doc.y = panelY + panelH + 22;

  // ---------------------------------------------------------------- sections
  const heading = (title: string) => {
    ensure(46);
    doc.moveDown(0.3);
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(11.5).fillColor(INK).text(title, L, y);
    doc.moveTo(L, doc.y + 4).lineTo(L + 36, doc.y + 4).lineWidth(2).strokeColor(ACCENT).stroke();
    doc.y += 12;
  };
  const paragraph = (text: string) => {
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155').text(text, L, doc.y, { width: CW, lineGap: 2.5, align: 'left' });
    doc.moveDown(0.8);
  };
  const bullets = (lines: string[]) => {
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      ensure(28);
      const y = doc.y;
      doc.circle(L + 4, y + 5, 2).fill(ACCENT);
      // "Label: details" lines get a bold label.
      const m = /^([^:]{2,60}):\s+(.+)$/.exec(line);
      if (m) {
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(INK).text(`${m[1]}: `, L + 14, y, { width: CW - 14, continued: true, lineGap: 2.5 });
        doc.font('Helvetica').fillColor('#334155').text(m[2]!, { lineGap: 2.5 });
      } else {
        doc.font('Helvetica').fontSize(9.5).fillColor('#334155').text(line, L + 14, y, { width: CW - 14, lineGap: 2.5 });
      }
      doc.moveDown(0.35);
    }
    doc.moveDown(0.5);
  };

  if (p.idealFor) { heading('Ideal for'); paragraph(p.idealFor); }

  // Deliverables as tiles (social media packages).
  const deliverables = Array.isArray(p.deliverables) ? (p.deliverables as { contentTypeKey?: string; quantity?: number }[]).filter((d) => d?.contentTypeKey && Number(d.quantity) > 0) : [];
  if (deliverables.length) {
    heading(p.billingCycle === 'monthly' ? 'Deliverables per cycle' : 'Deliverables');
    ensure(64);
    const n = Math.min(deliverables.length, 4), gap = 10, tw = (CW - gap * (n - 1)) / n, ty = doc.y;
    deliverables.slice(0, 4).forEach((d, i) => {
      const x = L + i * (tw + gap);
      doc.roundedRect(x, ty, tw, 54, 6).lineWidth(1).strokeColor(LINE).fillAndStroke('#ffffff', LINE);
      doc.font('Helvetica-Bold').fontSize(20).fillColor(ACCENT).text(String(d.quantity), x, ty + 9, { width: tw, align: 'center' });
      const label = DEFAULT_CONTENT_TYPES.find((c) => c.key === d.contentTypeKey)?.name ?? String(d.contentTypeKey);
      doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(label, x + 4, ty + 35, { width: tw - 8, align: 'center' });
    });
    doc.y = ty + 54 + 16;
  }

  if (p.features) { heading('What’s included'); bullets(p.features.split('\n')); }
  if (p.exclusions) { heading('Not included'); paragraph(p.exclusions); }
  if (p.terms) { heading('Terms & conditions'); doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(p.terms, L, doc.y, { width: CW, lineGap: 2 }); doc.moveDown(0.6); }

  // Closing call to action: full box, a compact one-line box when space is short, or a new page.
  const contact = [company.phone, company.email, company.website].filter(Boolean).join('   ·   ') || 'Contact your Dulan Progiciel representative for a quotation.';
  const room = bottom() - doc.y;
  if (room >= 72 || room < 30) {
    ensure(72);
    doc.y += 6;
    const cy = doc.y;
    doc.roundedRect(L, cy, CW, 56, 8).fill(NAVY);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#ffffff').text('Ready to get started?', L + 20, cy + 13, { width: CW - 40 });
    doc.font('Helvetica').fontSize(9).fillColor('#cbd5e1').text(contact, L + 20, cy + 31, { width: CW - 40 });
  } else {
    const cy = doc.y + 1;
    doc.roundedRect(L, cy, CW, 28, 6).fill(NAVY);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#ffffff').text('Ready to get started?', L + 16, cy + 9, { continued: true, lineBreak: false });
    doc.font('Helvetica').fillColor('#cbd5e1').text(`   ${contact}`, { lineBreak: false });
  }

  // ---------------------------------------------------------------- footer on every page
  const range = doc.bufferedPageRange();
  const generated = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Colombo' }).format(new Date());
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // writing in the margin must not start a new page
    const fy = doc.page.height - 45;
    doc.moveTo(L, fy - 8).lineTo(R, fy - 8).lineWidth(0.5).strokeColor(LINE).stroke();
    const left = [company.name, company.address].filter(Boolean).join(' · ');
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(left, L, fy, { width: CW * 0.6, lineBreak: false, ellipsis: true, height: 10 });
    doc.text(`Generated ${generated}  ·  Page ${i - range.start + 1} of ${range.count}`, L + CW * 0.6, fy, { width: CW * 0.4, align: 'right', lineBreak: false, height: 10 });
  }
  doc.end();
  const safe = (p.code || p.name).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || `package-${id}`;
  return { pdf: await done, filename: `${safe}.pdf` };
}
