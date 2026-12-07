/**
 * Invoice PDF (pdfkit), drawn from the invoice template edited under
 * System Settings → Invoice template. Company, bank and footer text come from
 * settings; layout comes from the template (or the built-in default).
 *
 * Layout rules:
 *  - Blocks above the items table are drawn where they were placed.
 *  - The items table grows with the number of lines and continues on new pages
 *    (header row repeated). Blocks below it move up or down with it.
 *  - "Pinned" blocks below the table (e.g. the footer) stay at their exact spot
 *    on the last page; the table never runs into them.
 */
import PDFDocument from 'pdfkit';
import {
  DEFAULT_INVOICE_TEMPLATE, SAMPLE_INVOICE_CONTEXT, PAGE, InvoiceTemplate, InvoiceRenderContext, TemplateBlock, ItemsBlock, TotalsBlock, TextBlock, invoiceTemplateSchema,
  fillTemplateText, isBelowTable, itemsColumns, itemsHeaderHeight, itemsRowMinHeight, totalsRows, totalsRowHeight, ITEMS_CELL_PAD,
} from '@dulan/domain';
import { prisma, notFound, logger } from '../../lib/core.js';
import { getSetting } from '../../lib/services.js';
import { storage } from '../files/router.js';

export const TEMPLATE_SETTING = 'invoice.template';
const fmt = (v: unknown) => Number(v ?? 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateText = (v: unknown) => (v ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(String(v))) : '');

const FONTS: Record<InvoiceTemplate['font'], [string, string, string, string]> = {
  Helvetica: ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'],
  Times: ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic'],
  Courier: ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'],
};
const fontFor = (t: InvoiceTemplate, bold?: boolean, italic?: boolean) => FONTS[t.font][(bold ? 1 : 0) + (italic ? 2 : 0)]!;

/** The saved template, or the built-in default if none is saved or it no longer validates. */
export async function loadInvoiceTemplate(): Promise<{ template: InvoiceTemplate; isDefault: boolean }> {
  const raw = await getSetting(TEMPLATE_SETTING, '');
  if (!raw) return { template: DEFAULT_INVOICE_TEMPLATE, isDefault: true };
  try {
    return { template: invoiceTemplateSchema.parse(JSON.parse(raw)), isDefault: false };
  } catch (e) {
    logger.warn({ err: e }, 'Saved invoice template is invalid; using the default');
    return { template: DEFAULT_INVOICE_TEMPLATE, isDefault: true };
  }
}

/** Invoice with client, items and paid/balance, as the PDF needs it. */
export async function loadInvoiceForPdf(id: number) {
  const inv = await prisma.invoice.findUnique({ where: { id }, include: { client: { select: { id: true, name: true, email: true } }, items: true, receipts: true } });
  if (!inv) throw notFound();
  const paid = inv.receipts.filter((r) => !r.voidJournalId).reduce((a, r) => a + Number(r.amount), 0);
  return { ...inv, paid: paid.toFixed(2), balance: (Number(inv.total) - paid).toFixed(2) };
}

/** Everything a template can show, as display strings. */
export async function buildInvoiceContext(inv: any): Promise<InvoiceRenderContext> {
  const s = async (k: string) => getSetting(k, '');
  const snap = (inv.details?.clientSnapshot ?? {}) as Record<string, string>;
  const bankSnap = (inv.details?.bankSnapshot ?? {}) as Record<string, string>;
  const discount = Number(inv.discount ?? 0), tax = Number(inv.taxAmount ?? 0);
  const currency = inv.currency ?? 'LKR';
  return {
    currency,
    fields: {
      'company.name': await getSetting('company.name', 'Company'), 'company.tagline': await s('company.tagline'), 'company.address': await s('company.address'),
      'company.phone': await s('company.phone'), 'company.email': await s('company.email'), 'company.website': await s('company.website'),
      'company.tin': await s('company.tin'), 'company.vat': await s('tax.vatNumber'),
      'invoice.title': inv.status === 'VOID' ? 'INVOICE (VOID)' : 'INVOICE', 'invoice.number': String(inv.number ?? ''), 'invoice.issueDate': dateText(inv.issueDate),
      'invoice.dueDate': dateText(inv.dueDate), 'invoice.reference': inv.projectRef ?? '', 'invoice.servicePeriod': inv.servicePeriod ?? '',
      'invoice.status': inv.status ? String(inv.status).charAt(0) + String(inv.status).slice(1).toLowerCase() : '', 'invoice.currency': currency,
      'invoice.paymentTerms': inv.paymentTerms ?? '', 'invoice.notes': inv.notes ?? '', 'invoice.footer': await getSetting('invoice.footer', 'Thank you for your business.'),
      'client.name': inv.client?.name ?? snap.name ?? '', 'client.address': snap.address ?? '', 'client.tin': snap.tin ?? '', 'client.email': inv.client?.email ?? snap.email ?? '',
      'invoice.subtotal': fmt(inv.subtotal), 'invoice.discount': discount ? fmt(discount) : '', 'invoice.tax': tax ? fmt(tax) : '',
      'invoice.total': fmt(inv.total), 'invoice.paid': fmt(inv.paid), 'invoice.balance': fmt(inv.balance),
      'bank.beneficiary': bankSnap.beneficiary ?? await s('invoice.bank.beneficiary'), 'bank.name': bankSnap.bank ?? await s('invoice.bank.name'),
      'bank.branch': bankSnap.branch ?? await s('invoice.bank.branch'), 'bank.account': bankSnap.account ?? await s('invoice.bank.account'), 'bank.swift': bankSnap.swift ?? await s('invoice.bank.swift'),
    },
    items: (inv.items ?? []).map((it: any) => ({ description: String(it.description ?? ''), quantity: String(Number(it.quantity ?? 0)), unitPrice: fmt(it.unitPrice), amount: fmt(it.lineTotal) })),
    totals: { subtotal: fmt(inv.subtotal), discount: discount ? fmt(discount) : null, tax: tax ? fmt(tax) : null, total: fmt(inv.total), paid: fmt(inv.paid), balance: fmt(inv.balance) },
  };
}

/** Sample invoice for the editor, but with the company's real details, bank account and footer. */
export async function sampleInvoiceContext(): Promise<InvoiceRenderContext> {
  const real = await buildInvoiceContext({ items: [] });
  const fields = { ...SAMPLE_INVOICE_CONTEXT.fields };
  for (const [k, v] of Object.entries(real.fields)) if ((k.startsWith('company.') || k.startsWith('bank.') || k === 'invoice.footer') && v) fields[k] = v;
  return { ...SAMPLE_INVOICE_CONTEXT, fields };
}

/** Image bytes for an image block (PNG/JPEG uploaded to the template). */
async function templateImage(fileId: number): Promise<Buffer | null> {
  const f = await prisma.fileObject.findFirst({ where: { id: fileId, entityType: 'invoice_template', deletedAt: null } });
  if (!f || !/^image\/(png|jpeg)$/.test(f.mime)) return null;
  try { return await (await storage(f.storage === 's3' ? 's3' : 'local')).get(f.storageKey); } catch { return null; }
}

type Doc = PDFKit.PDFDocument;

function drawText(doc: Doc, t: InvoiceTemplate, b: TextBlock, y: number, ctx: InvoiceRenderContext) {
  const pad = b.padding ?? 0;
  if (b.background) doc.rect(b.x, y, b.w, b.h).fill(b.background);
  let text = fillTemplateText(b.text, ctx.fields);
  if (b.uppercase) text = text.toUpperCase();
  if (!text.trim()) return;
  doc.font(fontFor(t, b.bold, b.italic)).fontSize(b.fontSize).fillColor(b.color)
    .text(text, b.x + pad, y + pad, { width: Math.max(1, b.w - pad * 2), align: b.align, characterSpacing: b.letterSpacing ?? 0, lineBreak: true });
}

async function drawBlock(doc: Doc, t: InvoiceTemplate, b: TemplateBlock, y: number, ctx: InvoiceRenderContext) {
  switch (b.type) {
    case 'text': return drawText(doc, t, b, y, ctx);
    case 'rect': {
      if (!b.fill && !(b.stroke && b.strokeWidth)) return;
      doc.save();
      if (b.radius) doc.roundedRect(b.x, y, b.w, b.h, b.radius); else doc.rect(b.x, y, b.w, b.h);
      if (b.fill && b.stroke && b.strokeWidth) doc.lineWidth(b.strokeWidth).fillAndStroke(b.fill, b.stroke);
      else if (b.fill) doc.fill(b.fill);
      else doc.lineWidth(b.strokeWidth).stroke(b.stroke!);
      doc.restore();
      return;
    }
    case 'line': {
      doc.save().lineWidth(b.thickness).strokeColor(b.color);
      if (b.w >= b.h) doc.moveTo(b.x, y + b.h / 2).lineTo(b.x + b.w, y + b.h / 2); else doc.moveTo(b.x + b.w / 2, y).lineTo(b.x + b.w / 2, y + b.h);
      doc.stroke().restore();
      return;
    }
    case 'image': {
      if (!b.fileId) return;
      const img = await templateImage(b.fileId);
      if (!img) return;
      try {
        if (b.fit === 'cover') { doc.save().rect(b.x, y, b.w, b.h).clip(); doc.image(img, b.x, y, { cover: [b.w, b.h], align: 'center', valign: 'center' }); doc.restore(); }
        else doc.image(img, b.x, y, { fit: [b.w, b.h], align: 'center', valign: 'center' });
      } catch (e) { logger.warn({ err: e, fileId: b.fileId }, 'Invoice template image could not be drawn'); }
      return;
    }
    case 'totals': return drawTotals(doc, t, b, y, ctx);
    case 'items': return; // drawn separately (it controls pagination)
  }
}

function drawTotals(doc: Doc, t: InvoiceTemplate, b: TotalsBlock, y: number, ctx: InvoiceRenderContext) {
  const rh = totalsRowHeight(b);
  const labelW = b.w * 0.55;
  for (const r of totalsRows(b, ctx.totals, ctx.currency)) {
    if (r.key === 'total') doc.save().moveTo(b.x, y).lineTo(b.x + b.w, y).lineWidth(0.75).strokeColor(b.accent).stroke().restore();
    if (r.highlight) doc.rect(b.x, y + 1, b.w, rh - 2).fill(b.accent);
    const color = r.highlight ? '#ffffff' : b.color;
    const ty = y + (rh - b.fontSize * 1.16) / 2;
    doc.font(fontFor(t, r.strong)).fontSize(b.fontSize).fillColor(color);
    doc.text(r.label, b.x + 6, ty, { width: labelW - 6, align: 'right', lineBreak: false });
    doc.text(r.value, b.x + labelW, ty, { width: b.w - labelW - 6, align: 'right', lineBreak: false });
    y += rh;
  }
}

/** Draws the items table from (page, y); returns the y where it ends on the final page. */
function drawItems(doc: Doc, t: InvoiceTemplate, b: ItemsBlock, ctx: InvoiceRenderContext, bottomLimit: number): number {
  const cols = itemsColumns(b);
  const headerH = itemsHeaderHeight(b);
  const pad = ITEMS_CELL_PAD;
  const header = (y: number) => {
    doc.rect(b.x, y, b.w, headerH).fill(b.headerBg);
    doc.font(fontFor(t, true)).fontSize(b.fontSize).fillColor(b.headerColor);
    for (const c of cols) doc.text(c.key === 'amount' ? `${b.labels.amount} (${ctx.currency})` : b.labels[c.key], b.x + c.x + pad, y + (headerH - b.fontSize * 1.16) / 2, { width: c.w - pad * 2, align: c.align, lineBreak: false });
    return y + headerH;
  };
  let y = header(b.y);
  doc.font(fontFor(t)).fontSize(b.fontSize);
  ctx.items.forEach((it, i) => {
    const descH = doc.heightOfString(it.description, { width: cols[0]!.w - pad * 2 });
    const rh = Math.max(itemsRowMinHeight(b), descH + 10);
    if (y + rh > bottomLimit) { doc.addPage(); y = header(PAGE.margin); doc.font(fontFor(t)).fontSize(b.fontSize); }
    if (b.stripe && i % 2 === 1) doc.rect(b.x, y, b.w, rh).fill(b.stripe);
    doc.fillColor(b.textColor).font(fontFor(t)).fontSize(b.fontSize);
    for (const c of cols) doc.text(it[c.key], b.x + c.x + pad, y + 5, { width: c.w - pad * 2, align: c.align });
    doc.save().moveTo(b.x, y + rh).lineTo(b.x + b.w, y + rh).lineWidth(0.5).strokeColor(b.borderColor).stroke().restore();
    y += rh;
  });
  if (!ctx.items.length) { doc.font(fontFor(t, false, true)).fillColor(b.textColor).text('No items', b.x + pad, y + 5); y += itemsRowMinHeight(b); }
  return y;
}

export async function renderInvoicePdf(inv: any, opts: { template?: InvoiceTemplate; context?: InvoiceRenderContext } = {}): Promise<Buffer> {
  const t = opts.template ?? (await loadInvoiceTemplate()).template;
  const ctx = opts.context ?? (await buildInvoiceContext(inv));
  const doc = new PDFDocument({ size: 'A4', margins: { top: 0, bottom: 0, left: 0, right: 0 }, info: { Title: `Invoice ${ctx.fields['invoice.number'] ?? ''}`, Author: ctx.fields['company.name'] ?? '' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const items = t.blocks.find((b): b is ItemsBlock => b.type === 'items')!;
  const designBottom = items.y + items.h;
  const above = t.blocks.filter((b) => b !== items && !isBelowTable(b, items));
  const below = t.blocks.filter((b) => isBelowTable(b, items) && !b.pinned).sort((a, b) => a.y - b.y);
  const pinned = t.blocks.filter((b) => isBelowTable(b, items) && b.pinned);
  const bottomLimit = pinned.length ? Math.min(...pinned.map((b) => b.y)) - 8 : PAGE.height - PAGE.margin;

  for (const b of above) await drawBlock(doc, t, b, b.y, ctx);
  const tableEnd = drawItems(doc, t, items, ctx, bottomLimit);
  let shift = tableEnd - designBottom;
  let freshPage = false;
  for (const b of below) {
    let y = b.y + shift;
    if (y + b.h > bottomLimit && !freshPage) { doc.addPage(); shift = PAGE.margin - b.y; y = PAGE.margin; freshPage = true; }
    await drawBlock(doc, t, b, y, ctx);
  }
  for (const b of pinned) await drawBlock(doc, t, b, b.y, ctx);
  doc.end();
  return done;
}
