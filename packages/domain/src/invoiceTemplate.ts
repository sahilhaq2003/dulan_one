/**
 * Invoice template: a page of positioned blocks, edited on a canvas in
 * System Settings and rendered to PDF by the API. Shared by both sides so the
 * canvas and the PDF agree on fields, defaults and validation.
 *
 * Units are PDF points (1/72 inch). The page is A4: 595.28 × 841.89 pt.
 */
import { z } from 'zod';

export const PAGE = { width: 595.28, height: 841.89, margin: 40 } as const;
export const TEMPLATE_FONTS = ['Helvetica', 'Times', 'Courier'] as const;
export type TemplateFont = (typeof TEMPLATE_FONTS)[number];

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a #rrggbb colour');
const base = {
  id: z.string().min(1).max(40),
  x: z.number().min(-PAGE.width).max(PAGE.width * 2),
  y: z.number().min(-PAGE.height).max(PAGE.height * 2),
  w: z.number().min(4).max(PAGE.width * 2),
  h: z.number().min(1).max(PAGE.height * 2),
  locked: z.boolean().optional(),
  /** Below the items table: stay at this exact spot on the last page instead of moving with the table. */
  pinned: z.boolean().optional(),
  name: z.string().max(60).optional(),
};

export const textBlockSchema = z.object({
  ...base, type: z.literal('text'),
  text: z.string().max(4000),
  fontSize: z.number().min(5).max(72),
  bold: z.boolean().optional(), italic: z.boolean().optional(),
  color, align: z.enum(['left', 'center', 'right']),
  background: color.nullable().optional(),
  padding: z.number().min(0).max(40).optional(),
  uppercase: z.boolean().optional(),
  letterSpacing: z.number().min(0).max(10).optional(),
});
export const imageBlockSchema = z.object({ ...base, type: z.literal('image'), fileId: z.number().int().positive().nullable(), fit: z.enum(['contain', 'cover']) });
export const rectBlockSchema = z.object({ ...base, type: z.literal('rect'), fill: color.nullable(), stroke: color.nullable(), strokeWidth: z.number().min(0).max(20), radius: z.number().min(0).max(100) });
export const lineBlockSchema = z.object({ ...base, type: z.literal('line'), color, thickness: z.number().min(0.25).max(20) });
export const itemsBlockSchema = z.object({
  ...base, type: z.literal('items'),
  fontSize: z.number().min(6).max(16),
  headerBg: color, headerColor: color, textColor: color, borderColor: color,
  stripe: color.nullable(),
  labels: z.object({ description: z.string().max(40), quantity: z.string().max(40), unitPrice: z.string().max(40), amount: z.string().max(40) }),
  showQuantity: z.boolean(), showUnitPrice: z.boolean(),
});
export const totalsBlockSchema = z.object({
  ...base, type: z.literal('totals'),
  fontSize: z.number().min(6).max(18),
  color, accent: color,
  highlightBalance: z.boolean(),
  labels: z.object({ subtotal: z.string().max(40), discount: z.string().max(40), tax: z.string().max(40), total: z.string().max(40), paid: z.string().max(40), balance: z.string().max(40) }),
  showPaid: z.boolean(),
});

export const blockSchema = z.discriminatedUnion('type', [textBlockSchema, imageBlockSchema, rectBlockSchema, lineBlockSchema, itemsBlockSchema, totalsBlockSchema]);
export const invoiceTemplateSchema = z.object({
  version: z.literal(1),
  font: z.enum(TEMPLATE_FONTS),
  accent: color,
  blocks: z.array(blockSchema).max(120),
}).superRefine((t, ctx) => {
  if (t.blocks.filter((b) => b.type === 'items').length !== 1) ctx.addIssue({ code: 'custom', message: 'The template needs exactly one items table.' });
  if (t.blocks.filter((b) => b.type === 'totals').length > 1) ctx.addIssue({ code: 'custom', message: 'Only one totals block is allowed.' });
  if (new Set(t.blocks.map((b) => b.id)).size !== t.blocks.length) ctx.addIssue({ code: 'custom', message: 'Block ids must be unique.' });
});

export type TextBlock = z.infer<typeof textBlockSchema>;
export type ImageBlock = z.infer<typeof imageBlockSchema>;
export type RectBlock = z.infer<typeof rectBlockSchema>;
export type LineBlock = z.infer<typeof lineBlockSchema>;
export type ItemsBlock = z.infer<typeof itemsBlockSchema>;
export type TotalsBlock = z.infer<typeof totalsBlockSchema>;
export type TemplateBlock = z.infer<typeof blockSchema>;
export type InvoiceTemplate = z.infer<typeof invoiceTemplateSchema>;

/** Merge fields available in text blocks, written as {{key}}. */
export const INVOICE_FIELDS: { key: string; label: string; group: string }[] = [
  { key: 'company.name', label: 'Company name', group: 'Company' },
  { key: 'company.tagline', label: 'Tagline', group: 'Company' },
  { key: 'company.address', label: 'Address', group: 'Company' },
  { key: 'company.phone', label: 'Phone', group: 'Company' },
  { key: 'company.email', label: 'Email', group: 'Company' },
  { key: 'company.website', label: 'Website', group: 'Company' },
  { key: 'company.tin', label: 'TIN', group: 'Company' },
  { key: 'company.vat', label: 'VAT number', group: 'Company' },
  { key: 'invoice.title', label: 'Title (INVOICE / VOID)', group: 'Invoice' },
  { key: 'invoice.number', label: 'Invoice number', group: 'Invoice' },
  { key: 'invoice.issueDate', label: 'Issue date', group: 'Invoice' },
  { key: 'invoice.dueDate', label: 'Due date', group: 'Invoice' },
  { key: 'invoice.reference', label: 'Project reference', group: 'Invoice' },
  { key: 'invoice.servicePeriod', label: 'Service period', group: 'Invoice' },
  { key: 'invoice.status', label: 'Status', group: 'Invoice' },
  { key: 'invoice.currency', label: 'Currency', group: 'Invoice' },
  { key: 'invoice.paymentTerms', label: 'Payment terms', group: 'Invoice' },
  { key: 'invoice.notes', label: 'Notes', group: 'Invoice' },
  { key: 'invoice.footer', label: 'Footer text (settings)', group: 'Invoice' },
  { key: 'client.name', label: 'Client name', group: 'Client' },
  { key: 'client.address', label: 'Client address', group: 'Client' },
  { key: 'client.tin', label: 'Client TIN', group: 'Client' },
  { key: 'client.email', label: 'Client email', group: 'Client' },
  { key: 'invoice.subtotal', label: 'Subtotal', group: 'Amounts' },
  { key: 'invoice.discount', label: 'Discount', group: 'Amounts' },
  { key: 'invoice.tax', label: 'Tax (VAT)', group: 'Amounts' },
  { key: 'invoice.total', label: 'Total', group: 'Amounts' },
  { key: 'invoice.paid', label: 'Paid', group: 'Amounts' },
  { key: 'invoice.balance', label: 'Balance due', group: 'Amounts' },
  { key: 'bank.beneficiary', label: 'Beneficiary', group: 'Bank' },
  { key: 'bank.name', label: 'Bank', group: 'Bank' },
  { key: 'bank.branch', label: 'Branch', group: 'Bank' },
  { key: 'bank.account', label: 'Account number', group: 'Bank' },
  { key: 'bank.swift', label: 'SWIFT', group: 'Bank' },
];

/** Data a template is rendered with (built by the API from an invoice). */
export interface InvoiceRenderContext {
  fields: Record<string, string>;
  currency: string;
  items: { description: string; quantity: string; unitPrice: string; amount: string }[];
  totals: { subtotal: string; discount: string | null; tax: string | null; total: string; paid: string; balance: string };
}

const FIELD_RE = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;
/**
 * Replaces {{fields}}. A line whose fields are all empty is dropped, so
 * "TIN {{company.tin}}" disappears when there is no TIN.
 */
export function fillTemplateText(text: string, fields: Record<string, string>): string {
  return text.split('\n').flatMap((line) => {
    const keys = [...line.matchAll(FIELD_RE)].map((m) => m[1]!);
    if (keys.length && keys.every((k) => !(fields[k] ?? '').trim())) return [];
    return [line.replace(FIELD_RE, (_, k: string) => fields[k] ?? '')];
  }).join('\n');
}

/** A block is "below the table" (moves with it) if it starts under the table's designed bottom edge. */
export const isBelowTable = (b: TemplateBlock, items: ItemsBlock) => b.type !== 'items' && b.y >= items.y + items.h - 0.5;

export const DEFAULT_INVOICE_TEMPLATE: InvoiceTemplate = {
  version: 1,
  font: 'Helvetica',
  accent: '#5369dc',
  blocks: [
    { id: 'band', type: 'rect', name: 'Header band', x: 0, y: 0, w: PAGE.width, h: 8, fill: '#5369dc', stroke: null, strokeWidth: 0, radius: 0, locked: false },
    { id: 'logo', type: 'image', name: 'Company logo', x: 40, y: 36, w: 58, h: 58, fileId: null, fit: 'contain' },
    { id: 'company', type: 'text', name: 'Company name', x: 108, y: 40, w: 225, h: 24, text: '{{company.name}}', fontSize: 18, bold: true, color: '#111d34', align: 'left' },
    { id: 'companyInfo', type: 'text', name: 'Company details', x: 108, y: 66, w: 225, h: 70, text: '{{company.tagline}}\n{{company.address}}\n{{company.phone}}  {{company.email}}\n{{company.website}}\nTIN {{company.tin}}\nVAT {{company.vat}}', fontSize: 8.5, color: '#5b6678', align: 'left' },
    { id: 'title', type: 'text', name: 'Title', x: 335, y: 38, w: 220, h: 30, text: '{{invoice.title}}', fontSize: 24, bold: true, color: '#111d34', align: 'right', letterSpacing: 1 },
    { id: 'meta', type: 'text', name: 'Invoice details', x: 335, y: 72, w: 220, h: 56, text: 'No. {{invoice.number}}\nIssued {{invoice.issueDate}}\nDue {{invoice.dueDate}}\nRef {{invoice.reference}}', fontSize: 9, color: '#5b6678', align: 'right' },
    { id: 'billToLabel', type: 'text', name: 'Bill to label', x: 40, y: 158, w: 200, h: 14, text: 'BILL TO', fontSize: 8, bold: true, color: '#5369dc', align: 'left', letterSpacing: 1 },
    { id: 'billTo', type: 'text', name: 'Client', x: 40, y: 174, w: 280, h: 48, text: '{{client.name}}\n{{client.address}}\nTIN {{client.tin}}', fontSize: 10, color: '#1c2b42', align: 'left' },
    { id: 'period', type: 'text', name: 'Service period', x: 335, y: 174, w: 220, h: 14, text: 'Service period: {{invoice.servicePeriod}}', fontSize: 9, color: '#5b6678', align: 'right' },
    { id: 'items', type: 'items', name: 'Items table', x: 40, y: 240, w: 515.28, h: 120, fontSize: 9, headerBg: '#eef1f7', headerColor: '#111d34', textColor: '#1c2b42', borderColor: '#e4e9f1', stripe: null, labels: { description: 'Description', quantity: 'Qty', unitPrice: 'Unit price', amount: 'Amount' }, showQuantity: true, showUnitPrice: true },
    { id: 'totals', type: 'totals', name: 'Totals', x: 335, y: 372, w: 220.28, h: 110, fontSize: 9.5, color: '#1c2b42', accent: '#5369dc', highlightBalance: true, labels: { subtotal: 'Subtotal', discount: 'Discount', tax: 'VAT', total: 'Total', paid: 'Paid', balance: 'Balance due' }, showPaid: true },
    { id: 'termsLabel', type: 'text', name: 'Payment terms label', x: 40, y: 500, w: 250, h: 14, text: 'PAYMENT TERMS', fontSize: 8, bold: true, color: '#5369dc', align: 'left', letterSpacing: 1 },
    { id: 'terms', type: 'text', name: 'Payment terms', x: 40, y: 516, w: 515, h: 30, text: '{{invoice.paymentTerms}}', fontSize: 9, color: '#1c2b42', align: 'left' },
    { id: 'bankLabel', type: 'text', name: 'Bank details label', x: 40, y: 556, w: 250, h: 14, text: 'BANK DETAILS', fontSize: 8, bold: true, color: '#5369dc', align: 'left', letterSpacing: 1 },
    { id: 'bank', type: 'text', name: 'Bank details', x: 40, y: 572, w: 300, h: 66, text: 'Beneficiary: {{bank.beneficiary}}\nBank: {{bank.name}}\nBranch: {{bank.branch}}\nAccount: {{bank.account}}\nSWIFT: {{bank.swift}}', fontSize: 9, color: '#1c2b42', align: 'left' },
    { id: 'footerLine', type: 'line', name: 'Footer line', x: 40, y: 790, w: 515.28, h: 1, color: '#e4e9f1', thickness: 0.75, pinned: true },
    { id: 'footer', type: 'text', name: 'Footer', x: 40, y: 798, w: 515.28, h: 14, text: '{{invoice.footer}}', fontSize: 8, color: '#5b6678', align: 'center', pinned: true },
  ],
};

/** Sample data for the editor when no invoice exists yet. */
export const SAMPLE_INVOICE_CONTEXT: InvoiceRenderContext = {
  currency: 'LKR',
  fields: {
    'company.name': 'Your Company (Pvt) Ltd', 'company.tagline': 'Software · Marketing · Design', 'company.address': '123 Main Street, Colombo 03', 'company.phone': '+94 11 234 5678',
    'company.email': 'accounts@example.com', 'company.website': 'www.example.com', 'company.tin': '123456789', 'company.vat': '',
    'invoice.title': 'INVOICE', 'invoice.number': 'INV-2026-0001', 'invoice.issueDate': '07 Dec 2026', 'invoice.dueDate': '21 Dec 2026', 'invoice.reference': 'PRJ-0042',
    'invoice.servicePeriod': 'December 2026', 'invoice.status': 'Issued', 'invoice.currency': 'LKR', 'invoice.paymentTerms': 'Payment due within 14 days of the invoice date.', 'invoice.notes': '',
    'invoice.footer': 'Thank you for your business.', 'client.name': 'Sample Client (Pvt) Ltd', 'client.address': '45 Lake Road, Kandy', 'client.tin': '', 'client.email': 'finance@client.example',
    'invoice.subtotal': '150,000.00', 'invoice.discount': '', 'invoice.tax': '', 'invoice.total': '150,000.00', 'invoice.paid': '50,000.00', 'invoice.balance': '100,000.00',
    'bank.beneficiary': 'Your Company (Pvt) Ltd', 'bank.name': 'Commercial Bank', 'bank.branch': 'Colombo', 'bank.account': '1000 2345 6789', 'bank.swift': 'CCEYLKLX',
  },
  items: [
    { description: 'Social media management (monthly)', quantity: '1', unitPrice: '75,000.00', amount: '75,000.00' },
    { description: 'Website maintenance', quantity: '1', unitPrice: '45,000.00', amount: '45,000.00' },
    { description: 'Ad creatives (set of 6)', quantity: '6', unitPrice: '5,000.00', amount: '30,000.00' },
  ],
  totals: { subtotal: '150,000.00', discount: null, tax: null, total: '150,000.00', paid: '50,000.00', balance: '100,000.00' },
};

/** Column layout of the items table, shared by canvas and PDF. Returns [x offset, width, align] per visible column. */
export function itemsColumns(b: ItemsBlock): { key: 'description' | 'quantity' | 'unitPrice' | 'amount'; x: number; w: number; align: 'left' | 'right' }[] {
  const qtyW = b.showQuantity ? Math.max(36, b.w * 0.1) : 0;
  const unitW = b.showUnitPrice ? Math.max(64, b.w * 0.18) : 0;
  const amtW = Math.max(76, b.w * 0.22);
  const descW = b.w - qtyW - unitW - amtW;
  const cols: { key: 'description' | 'quantity' | 'unitPrice' | 'amount'; x: number; w: number; align: 'left' | 'right' }[] = [{ key: 'description', x: 0, w: descW, align: 'left' }];
  let x = descW;
  if (b.showQuantity) { cols.push({ key: 'quantity', x, w: qtyW, align: 'right' }); x += qtyW; }
  if (b.showUnitPrice) { cols.push({ key: 'unitPrice', x, w: unitW, align: 'right' }); x += unitW; }
  cols.push({ key: 'amount', x, w: amtW, align: 'right' });
  return cols;
}
export const ITEMS_CELL_PAD = 6;
export const itemsHeaderHeight = (b: ItemsBlock) => b.fontSize + 12;
export const itemsRowMinHeight = (b: ItemsBlock) => b.fontSize + 10;
export const totalsRowHeight = (b: TotalsBlock) => b.fontSize * 1.9;
/** Visible totals rows (discount/tax only when non-zero), shared by canvas and PDF. */
export function totalsRows(b: TotalsBlock, t: InvoiceRenderContext['totals'], currency: string) {
  const rows: { key: string; label: string; value: string; strong?: boolean; highlight?: boolean }[] = [{ key: 'subtotal', label: b.labels.subtotal, value: t.subtotal }];
  if (t.discount) rows.push({ key: 'discount', label: b.labels.discount, value: `-${t.discount}` });
  if (t.tax) rows.push({ key: 'tax', label: b.labels.tax, value: t.tax });
  rows.push({ key: 'total', label: `${b.labels.total} (${currency})`, value: t.total, strong: true });
  if (b.showPaid) rows.push({ key: 'paid', label: b.labels.paid, value: t.paid });
  rows.push({ key: 'balance', label: b.labels.balance, value: t.balance, strong: true, highlight: b.highlightBalance });
  return rows;
}
/** Approximate line height used by pdfkit for the standard fonts (ascender − descender + gap). */
export const LINE_HEIGHT = 1.16;
