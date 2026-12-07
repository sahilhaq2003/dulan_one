/** Invoice PDF (pdfkit). Company details, bank details and terms come from settings, not code. */
import PDFDocument from 'pdfkit';
import { getSetting } from '../../lib/services.js';
import { ymd } from '../../lib/core.js';

const fmt = (v: unknown) => Number(v ?? 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function renderInvoicePdf(inv: any): Promise<Buffer> {
  const company = {
    name: await getSetting('company.name', 'Company'), address: await getSetting('company.address', ''), phone: await getSetting('company.phone', ''), email: await getSetting('company.email', ''),
    website: await getSetting('company.website', ''), tin: await getSetting('company.tin', ''), tagline: await getSetting('company.tagline', ''), vat: await getSetting('tax.vatNumber', ''),
  };
  const bank = (inv.details?.bankSnapshot ?? {}) as Record<string, string>;
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Invoice ${inv.number}`, Author: company.name } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const navy = '#111d34', muted = '#5b6678';
  doc.fillColor(navy).fontSize(18).font('Helvetica-Bold').text(company.name, 48, 48);
  doc.font('Helvetica').fontSize(9).fillColor(muted).text([company.tagline, company.address, [company.phone, company.email, company.website].filter(Boolean).join(' · '), company.tin ? `TIN ${company.tin}` : '', company.vat ? `VAT ${company.vat}` : ''].filter(Boolean).join('\n'), 48, 72, { width: 300 });
  doc.fillColor(navy).fontSize(22).font('Helvetica-Bold').text(inv.status === 'VOID' ? 'INVOICE (VOID)' : 'INVOICE', 330, 48, { width: 217, align: 'right' });
  doc.fontSize(9).font('Helvetica').fillColor(muted).text(`No. ${inv.number}\nIssued ${ymd(inv.issueDate)}\nDue ${ymd(inv.dueDate)}${inv.projectRef ? `\nRef ${inv.projectRef}` : ''}`, 330, 78, { width: 217, align: 'right' });

  let y = 160;
  doc.fillColor(navy).font('Helvetica-Bold').fontSize(10).text('Bill to', 48, y);
  doc.font('Helvetica').fillColor('#1c2b42').text([inv.client?.name, inv.details?.clientSnapshot?.address, inv.details?.clientSnapshot?.tin ? `TIN ${inv.details.clientSnapshot.tin}` : ''].filter(Boolean).join('\n'), 48, y + 14, { width: 260 });
  if (inv.servicePeriod) doc.text(`Service period: ${inv.servicePeriod}`, 330, y + 14, { width: 217, align: 'right' });

  y = 240;
  const cols = [48, 300, 360, 440];
  doc.rect(48, y, 499, 20).fill('#eef1f7');
  doc.fillColor(navy).font('Helvetica-Bold').fontSize(9);
  doc.text('Description', cols[0] + 6, y + 6); doc.text('Qty', cols[1], y + 6, { width: 50, align: 'right' }); doc.text('Unit price', cols[2], y + 6, { width: 70, align: 'right' }); doc.text(`Amount (${inv.currency})`, cols[3], y + 6, { width: 101, align: 'right' });
  y += 26;
  doc.font('Helvetica').fillColor('#1c2b42');
  for (const it of inv.items ?? []) {
    const h = Math.max(16, doc.heightOfString(it.description, { width: 240 }) + 6);
    if (y + h > 700) { doc.addPage(); y = 48; }
    doc.text(it.description, cols[0] + 6, y, { width: 240 });
    doc.text(String(Number(it.quantity)), cols[1], y, { width: 50, align: 'right' });
    doc.text(fmt(it.unitPrice), cols[2], y, { width: 70, align: 'right' });
    doc.text(fmt(it.lineTotal), cols[3], y, { width: 101, align: 'right' });
    y += h;
  }
  doc.moveTo(48, y).lineTo(547, y).strokeColor('#e4e9f1').stroke();
  y += 8;
  const totals: [string, unknown][] = [['Subtotal', inv.subtotal], ...(Number(inv.discount) ? [['Discount', `-${fmt(inv.discount)}`] as [string, unknown]] : []), ...(Number(inv.taxAmount) ? [['VAT', inv.taxAmount] as [string, unknown]] : []), ['Total (LKR)', inv.total], ['Paid', inv.paid], ['Balance due', inv.balance]];
  for (const [label, val] of totals) {
    doc.font(label === 'Balance due' || label === 'Total (LKR)' ? 'Helvetica-Bold' : 'Helvetica').text(label, 330, y, { width: 110, align: 'right' }).text(typeof val === 'string' && val.startsWith('-') ? val : fmt(val), cols[3], y, { width: 101, align: 'right' });
    y += 16;
  }
  y += 16;
  if (inv.paymentTerms) { doc.font('Helvetica-Bold').fillColor(navy).text('Payment terms', 48, y); doc.font('Helvetica').fillColor('#1c2b42').text(inv.paymentTerms, 48, y + 13, { width: 499 }); y = doc.y + 12; }
  if (bank.account) {
    doc.font('Helvetica-Bold').fillColor(navy).text('Bank details', 48, y);
    doc.font('Helvetica').fillColor('#1c2b42').text([bank.beneficiary && `Beneficiary: ${bank.beneficiary}`, bank.bank && `Bank: ${bank.bank}`, bank.branch && `Branch: ${bank.branch}`, `Account: ${bank.account}`, bank.swift && `SWIFT: ${bank.swift}`].filter(Boolean).join('\n'), 48, y + 13);
  }
  doc.fontSize(8).fillColor(muted).text(await getSetting('invoice.footer', 'Thank you for your business.'), 48, 790, { width: 499, align: 'center' });
  doc.end();
  return done;
}
