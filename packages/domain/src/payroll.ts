/**
 * Sri Lankan payroll calculation as implemented in the legacy createPayroll():
 * EPF employee / employer and ETF employer percentages come from settings
 * (legacy defaults 8 / 12 / 3). APIT is entered, not calculated, because tax
 * tables change; the system never invents statutory rates.
 */
import { Minor, percentOf } from './money.js';
import { AccountingError, AccountMap, DEFAULT_ACCOUNTS, PostingLine, credit, debit } from './accounting.js';

export interface PayrollSettings {
  epfEmployeePct: string;
  epfEmployerPct: string;
  etfEmployerPct: string;
}
export interface PayrollInput {
  base: Minor;
  allowances?: Minor;
  commission?: Minor;
  epfEarnings?: Minor; // portion of gross liable for EPF/ETF
  apit?: Minor;
  deductions?: Minor;
  employmentType: string;
  period: string; // YYYY-MM
}
export interface PayrollResult {
  base: Minor; allowances: Minor; commission: Minor; gross: Minor; epfEarnings: Minor;
  epfEmployee: Minor; epfEmployer: Minor; etfEmployer: Minor; apit: Minor; deductions: Minor; net: Minor;
}

export function calculatePayroll(p: PayrollInput, s: PayrollSettings): PayrollResult {
  if (['CONTRACT', 'FREELANCE', 'Contractor'].includes(p.employmentType))
    throw new AccountingError('Use Team payments for contractors and freelancers.');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.period)) throw new AccountingError('Use a YYYY-MM payroll period.');
  const allowances = p.allowances ?? 0;
  const commission = p.commission ?? 0;
  const gross = p.base + allowances + commission;
  const epfEarnings = p.epfEarnings ?? 0;
  if (epfEarnings > gross) throw new AccountingError('EPF earnings cannot exceed gross earnings.');
  const apit = p.apit ?? 0;
  const deductions = p.deductions ?? 0;
  const epfEmployee = percentOf(epfEarnings, s.epfEmployeePct);
  const epfEmployer = percentOf(epfEarnings, s.epfEmployerPct);
  const etfEmployer = percentOf(epfEarnings, s.etfEmployerPct);
  const net = gross - epfEmployee - apit - deductions;
  if (gross <= 0 || net < 0) throw new AccountingError('Check gross earnings and deductions.');
  return { base: p.base, allowances, commission, gross, epfEarnings, epfEmployee, epfEmployer, etfEmployer, apit, deductions, net };
}

/** Journal lines identical to the legacy posting. Deductions credit receivable (staff advances). */
export function payrollPosting(r: PayrollResult, acc: AccountMap = { ...DEFAULT_ACCOUNTS }): PostingLine[] {
  const lines: PostingLine[] = [];
  if (r.base + r.allowances) lines.push(debit(acc.salaryExpense, r.base + r.allowances));
  if (r.commission) lines.push(debit(acc.commissionExpense, r.commission));
  if (r.epfEmployer) lines.push(debit(acc.epfEmployerExpense, r.epfEmployer));
  if (r.etfEmployer) lines.push(debit(acc.etfEmployerExpense, r.etfEmployer));
  if (r.net) lines.push(credit(acc.salariesPayable, r.net));
  if (r.epfEmployee + r.epfEmployer) lines.push(credit(acc.epfPayable, r.epfEmployee + r.epfEmployer));
  if (r.etfEmployer) lines.push(credit(acc.etfPayable, r.etfEmployer));
  if (r.apit) lines.push(credit(acc.apitPayable, r.apit));
  if (r.deductions) lines.push(credit(acc.receivable, r.deductions));
  return lines;
}
