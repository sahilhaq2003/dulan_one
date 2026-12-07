/** CSV helpers (dependency-free). */
export interface Column { key: string; label: string; type?: 'text' | 'number' | 'money' | 'date' }

/** Prevents spreadsheet formula injection (=, +, -, @ at the start of a cell). */
export const csvCell = (v: unknown): string => {
  let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(columns: Column[], rows: Record<string, unknown>[]): string {
  return [columns.map((c) => csvCell(c.label)).join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(','))].join('\r\n') + '\r\n';
}

