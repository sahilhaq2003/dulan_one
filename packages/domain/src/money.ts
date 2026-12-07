/**
 * Money helpers. All arithmetic is done on integer minor units (cents) so that
 * no floating-point rounding can creep into financial results. Values cross the
 * database boundary as DECIMAL strings ("1234.50") and are converted here.
 */
export type Minor = number;

export class MoneyError extends Error {}

const MAX_MINOR = 99_999_999_999_999; // DECIMAL(18,2) headroom, matches legacy limit

/** Parse "1,234.5", "1234.50", 1234.5 → 123450. Rejects >2 decimals and NaN. */
export function toMinor(value: string | number | { toString(): string }, opts: { allowNegative?: boolean } = {}): Minor {
  let s = typeof value === 'number' ? numberToPlain(value) : String(value);
  s = s.trim().replace(/,/g, '');
  const m = /^(-)?(\d{1,15})(?:\.(\d{1,}))?$/.exec(s);
  if (!m) throw new MoneyError(`Invalid amount: "${value}"`);
  const [, neg, whole, fracRaw = ''] = m;
  const frac = fracRaw.replace(/0+$/, '');
  if (frac.length > 2) throw new MoneyError('Amounts can have at most two decimal places.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (minor > MAX_MINOR) throw new MoneyError('Amount exceeds the supported limit.');
  if (neg && minor !== 0 && !opts.allowNegative) throw new MoneyError('Amount cannot be negative.');
  return neg ? -minor : minor;
}

function numberToPlain(n: number): string {
  if (!Number.isFinite(n)) throw new MoneyError('Amount must be a finite number.');
  // Round to 6 dp first to strip binary noise like 0.1+0.2.
  return (Math.round(n * 1e6) / 1e6).toFixed(6);
}

/** 123450 → "1234.50" (DB / API representation). */
export function fromMinor(minor: Minor): string {
  assertInt(minor);
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const s = `${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return neg ? `-${s}` : s;
}

/** 123450 → "1,234.50" */
export function formatMinor(minor: Minor, currency?: string): string {
  const [w, f] = fromMinor(Math.abs(minor)).split('.');
  const body = `${w.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${f}`;
  return `${minor < 0 ? '-' : ''}${currency ? currency + ' ' : ''}${body}`;
}

export function assertInt(n: number): void {
  if (!Number.isSafeInteger(n)) throw new MoneyError(`Not an integer minor amount: ${n}`);
}

/** Round half away from zero (same behaviour as PHP round() in the legacy system). */
export function roundHalfAway(x: number): number {
  const r = Math.round(Math.abs(x) * 1e6) / 1e6; // neutralise float noise
  return Math.sign(x) * Math.floor(r + 0.5);
}

/** Multiply a minor amount by a decimal string rate, e.g. percentage "18" / 100. */
export function percentOf(minor: Minor, percent: string | number): Minor {
  const p = decimalToRatio(String(percent));
  return roundHalfAway((minor * p.num) / p.den / 100);
}

/** Multiply minor by a decimal quantity like "1.5" or "2.125" exactly, then round. */
export function multiply(minor: Minor, factor: string | number): Minor {
  const p = decimalToRatio(String(factor));
  return roundHalfAway((minor * p.num) / p.den);
}

/** Basis points: 5000 bp = 50%. */
export function basisPoints(minor: Minor, bp: number): Minor {
  return roundHalfAway((minor * bp) / 10000);
}

function decimalToRatio(s: string): { num: number; den: number } {
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s.trim());
  if (!m) throw new MoneyError(`Invalid decimal: ${s}`);
  const frac = m[3] ?? '';
  if (frac.length > 6) throw new MoneyError('At most 6 decimal places are supported.');
  const den = 10 ** frac.length;
  const num = Number(m[2]) * den + Number(frac || '0');
  return { num: m[1] ? -num : num, den };
}

export function sum(values: Minor[]): Minor {
  return values.reduce((a, b) => a + b, 0);
}

/**
 * Split an amount by weights without losing or creating a cent (largest
 * remainder method). Used for instalment plans and cost allocations.
 */
export function allocate(total: Minor, weights: number[]): Minor[] {
  assertInt(total);
  if (!weights.length) return [];
  const w = weights.reduce((a, b) => a + b, 0);
  if (w <= 0) throw new MoneyError('Weights must add up to more than zero.');
  const raw = weights.map((x) => (total * x) / w);
  const base = raw.map((x) => Math.floor(x));
  let rest = total - sum(base);
  const order = raw.map((x, i) => ({ i, frac: x - Math.floor(x) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const o of order) {
    if (rest <= 0) break;
    base[o.i] += 1;
    rest -= 1;
  }
  return base;
}

/** Convert foreign currency to LKR using "LKR per unit" rate (legacy semantics). */
export function convertToBase(minor: Minor, currency: string, rate: string): Minor {
  if (!/^[A-Z]{3}$/.test(currency)) throw new MoneyError('Use a three-letter currency code.');
  if (!/^\d{1,6}(\.\d{1,6})?$/.test(rate) || Number(rate) <= 0) throw new MoneyError('Enter a positive exchange rate.');
  if (currency === 'LKR' && Number(rate) !== 1) throw new MoneyError('LKR uses rate 1.');
  const out = multiply(minor, rate);
  if (out > MAX_MINOR) throw new MoneyError('Converted amount exceeds the supported limit.');
  return out;
}
