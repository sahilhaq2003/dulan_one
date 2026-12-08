/**
 * Accessible UI primitives (Radix-based where behaviour matters: dialogs,
 * menus, tabs). Kept in one module so the design system stays consistent.
 */
import { forwardRef, ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import { X, Loader2, Inbox, AlertTriangle, ChevronLeft, ChevronRight, ChevronDown, Check, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
const variants: Record<Variant, string> = {
  primary: 'bg-primary text-primary-fg hover:opacity-90',
  secondary: 'bg-muted text-fg hover:bg-border',
  outline: 'border border-border bg-surface hover:bg-muted',
  ghost: 'hover:bg-muted',
  danger: 'bg-danger text-white hover:opacity-90',
};
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'icon'; loading?: boolean }>(
  ({ className, variant = 'primary', size = 'md', loading, children, disabled, ...p }, ref) => (
    <button ref={ref} disabled={disabled || loading} className={cn('inline-flex items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50', size === 'sm' ? 'h-8 px-2.5' : size === 'icon' ? 'h-9 w-9' : 'h-9 px-3.5', variants[variant], className)} {...p}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';

const field = 'w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg placeholder:text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(field, 'h-9', className)} {...p} />);
Input.displayName = 'Input';
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(field, 'min-h-[84px]', className)} {...p} />);
Textarea.displayName = 'Textarea';
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => <select ref={ref} className={cn(field, 'h-9 pr-8', className)} {...p} />);
Select.displayName = 'Select';

export interface SelectOption { value: string; label: string; hint?: string }
export function SearchableSelect({
  options, value, onChange, placeholder = 'Select…', searchPlaceholder = 'Search…',
  id, disabled, clearable = true, onSearch, loading, className,
}: {
  options: SelectOption[];
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  id?: string;
  disabled?: boolean;
  clearable?: boolean;
  onSearch?: (q: string) => void;
  loading?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q) || (o.hint && o.hint.toLowerCase().includes(q)));
  }, [options, query]);

  const handleSearch = (next: string) => {
    setQuery(next);
    onSearch?.(next);
  };

  return (
    <Popover.Root open={open} onOpenChange={(next) => { setOpen(next); if (!next) handleSearch(''); }}>
      <Popover.Trigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          className={cn(field, 'flex h-9 items-center justify-between gap-2 text-left', !selected && 'text-subtle', className)}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <span className="flex shrink-0 items-center gap-1">
            {clearable && value && !disabled && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Clear selection"
                onClick={(e) => { e.stopPropagation(); onChange(''); }}
                className="rounded p-0.5 text-subtle hover:bg-muted hover:text-fg"
              >
                <X className="h-3.5 w-3.5" />
              </span>
            )}
            <ChevronDown className={cn('h-4 w-4 text-subtle transition-transform duration-150', open && 'rotate-180')} />
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="animate-dropdown-in z-[60] w-[var(--radix-popover-trigger-width)] min-w-[220px] rounded-lg border border-border bg-surface p-1.5 shadow-xl"
        >
          <div className="relative mb-1.5">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-8 w-full rounded-md border border-border bg-bg pl-8 pr-2.5 text-xs text-fg placeholder:text-subtle focus:border-primary focus:outline-none"
            />
          </div>
          <div className="max-h-60 overflow-y-auto">
            {loading && !filtered.length ? (
              <div className="flex items-center justify-center py-4 text-xs text-subtle">
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Loading…
              </div>
            ) : !filtered.length ? (
              <div className="py-4 text-center text-xs text-subtle">No matches found</div>
            ) : (
              filtered.map((o) => {
                const active = o.value === value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => { onChange(o.value); setOpen(false); handleSearch(''); }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-muted',
                      active && 'bg-primary/10 font-medium text-primary',
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      <span>{o.label}</span>
                      {o.hint && <span className="ml-1.5 text-xs text-subtle">{o.hint}</span>}
                    </span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function Field({ label, error, help, children, required, htmlFor }: { label: string; error?: string; help?: string; children: ReactNode; required?: boolean; htmlFor?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-subtle">{label}{required && <span className="text-danger"> *</span>}</label>
      {children}
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : help ? <p className="text-xs text-subtle">{help}</p> : null}
    </div>
  );
}

export const Card = ({ className, children, title, actions, description }: { className?: string; children: ReactNode; title?: ReactNode; actions?: ReactNode; description?: ReactNode }) => (
  // min-w-0: inside grids/flex rows a card must shrink to its track; otherwise charts (Recharts measures its parent) push the page wider than a phone screen.
  <section className={cn('min-w-0 rounded-lg border border-border bg-surface transition-shadow duration-200 hover:shadow-sm', className)}>
    {(title || actions) && <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3"><div className="min-w-0"><h2 className="text-sm font-semibold">{title}</h2>{description && <p className="mt-0.5 text-xs text-subtle">{description}</p>}</div>{actions}</header>}
    <div className="p-4">{children}</div>
  </section>
);

const tones: Record<string, string> = { neutral: 'bg-muted text-subtle', primary: 'bg-primary/10 text-primary', success: 'bg-success/10 text-success', warning: 'bg-warning/10 text-warning', danger: 'bg-danger/10 text-danger', accent: 'bg-accent/10 text-accent' };
export const Badge = ({ tone = 'neutral', children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) => <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone], className)}>{children}</span>;

export function statusTone(s?: string | null): keyof typeof tones {
  const v = (s ?? '').toLowerCase();
  if (/(done|paid|approved|completed|published|active|won|accepted|cleared|succeeded)/.test(v)) return 'success';
  if (/(overdue|rejected|failed|void|lost|blocked|cancel|dead|over)/.test(v)) return 'danger';
  if (/(review|pending|partial|submitted|waiting|scheduled|progress|queued|near)/.test(v)) return 'warning';
  if (/(draft|planning|new|to do|requested)/.test(v)) return 'neutral';
  return 'primary';
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-md bg-muted', className)} aria-hidden />;
export const Spinner = () => <Loader2 className="h-5 w-5 animate-spin text-subtle" aria-label="Loading" />;

export function EmptyState({ title, body, action, icon }: { title: string; body?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="text-subtle">{icon ?? <Inbox className="h-8 w-8" aria-hidden />}</div>
      <p className="font-medium">{title}</p>
      {body && <p className="max-w-md text-sm text-subtle">{body}</p>}
      {action}
    </div>
  );
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 rounded-lg border border-danger/30 bg-danger/5 px-6 py-8 text-center">
      <AlertTriangle className="h-6 w-6 text-danger" aria-hidden />
      <p className="font-medium">Something went wrong</p>
      <p className="text-sm text-subtle">{(error as Error)?.message ?? 'Unknown error'}</p>
      {retry && <Button variant="outline" size="sm" onClick={retry}>Try again</Button>}
    </div>
  );
}

export function Modal({ open, onOpenChange, title, description, children, footer, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-40 bg-navy/40 backdrop-blur-[2px]" />
        <Dialog.Content className={cn('animate-modal-in fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[95vw] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface shadow-xl', wide ? 'max-w-3xl' : 'max-w-lg')}>
          <div className="flex items-start justify-between border-b border-border px-5 py-4">
            <div><Dialog.Title className="font-semibold">{title}</Dialog.Title>{description && <Dialog.Description className="mt-0.5 text-sm text-subtle">{description}</Dialog.Description>}</div>
            <Dialog.Close className="rounded p-1 hover:bg-muted" aria-label="Close"><X className="h-4 w-4" /></Dialog.Close>
          </div>
          <div className="px-5 py-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Side-panel detail view. */
export function Sheet({ open, onOpenChange, title, children, width = 'max-w-xl' }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode; width?: string }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-40 bg-navy/35 backdrop-blur-[1px]" />
        <Dialog.Content className={cn('animate-slide-in-right fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-surface shadow-2xl', width)}>
          <div className="flex items-center justify-between border-b border-border px-5 py-3"><Dialog.Title className="font-semibold">{title}</Dialog.Title><Dialog.Close className="rounded p-1 hover:bg-muted" aria-label="Close"><X className="h-4 w-4" /></Dialog.Close></div>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          <div className="flex-1 overflow-y-auto p-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Confirm({ open, onOpenChange, title, body, confirmLabel = 'Confirm', danger, onConfirm, requireReason }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; body: string; confirmLabel?: string; danger?: boolean; onConfirm: (reason: string) => Promise<unknown> | void; requireReason?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} loading={busy} disabled={requireReason && reason.trim().length < 3} onClick={async () => { setBusy(true); try { await onConfirm(reason); onOpenChange(false); } finally { setBusy(false); } }}>{confirmLabel}</Button></>}>
      <p className="text-sm text-subtle">{body}</p>
      {requireReason && <div className="mt-3"><Field label="Reason" required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>}
    </Modal>
  );
}

export function TabsBar({ tabs, value, onChange, children }: { tabs: { value: string; label: ReactNode }[]; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <Tabs.Root value={value} onValueChange={onChange}>
      <Tabs.List className="mb-4 flex gap-1 overflow-x-auto border-b border-border" aria-label="Sections">
        {tabs.map((t) => <Tabs.Trigger key={t.value} value={t.value} className="-mb-px whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm text-subtle transition-colors duration-150 hover:text-fg data-[state=active]:border-primary data-[state=active]:font-medium data-[state=active]:text-fg">{t.label}</Tabs.Trigger>)}
      </Tabs.List>
      {children}
    </Tabs.Root>
  );
}
export const TabPanel = Tabs.Content;

export function DropdownMenu({ trigger, items, align = 'end' }: { trigger: ReactNode; items: ({ label: ReactNode; onSelect: () => void; danger?: boolean; icon?: ReactNode } | 'sep')[]; align?: 'start' | 'end' }) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align={align} sideOffset={6} className="animate-dropdown-in z-50 min-w-[180px] rounded-md border border-border bg-surface p-1 shadow-lg">
          {items.map((it, i) => it === 'sep' ? <Menu.Separator key={i} className="my-1 h-px bg-border" /> : (
            <Menu.Item key={i} onSelect={it.onSelect} className={cn('flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm outline-none transition-colors duration-100 data-[highlighted]:bg-muted', it.danger && 'text-danger')}>{it.icon}{it.label}</Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function PageHeader({ title, description, actions, breadcrumbs }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; breadcrumbs?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>{breadcrumbs}<h1 className="text-xl font-semibold tracking-tight">{title}</h1>{description && <p className="mt-0.5 text-sm text-subtle">{description}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const kpiIconTone = { default: 'bg-primary/10 text-primary', danger: 'bg-danger/10 text-danger', warning: 'bg-warning/10 text-warning', success: 'bg-success/10 text-success' };
/**
 * Headline figure. `icon` adds a coloured badge, `info` explains the metric in
 * plain words (shown as a tooltip), and clickable cards show a "View" cue.
 */
export function Kpi({ label, value, hint, onClick, tone, icon, info }: { label: string; value: ReactNode; hint?: ReactNode; onClick?: () => void; tone?: 'danger' | 'warning' | 'success'; icon?: ReactNode; info?: string }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} title={info} className={cn('group relative flex flex-col rounded-lg border border-border bg-surface p-4 text-left transition-all duration-200', onClick && 'hover:-translate-y-0.5 hover:border-primary/45 hover:bg-muted/35 hover:shadow-md active:translate-y-0', tone === 'danger' && 'border-l-4 border-l-danger', tone === 'warning' && 'border-l-4 border-l-warning')}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-subtle">{label}</p>
        {icon && <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-md [&>svg]:h-4 [&>svg]:w-4', kpiIconTone[tone ?? 'default'])} aria-hidden>{icon}</span>}
      </div>
      <p className={cn('mt-1 text-2xl font-semibold tabular', tone === 'danger' && 'text-danger', tone === 'warning' && 'text-warning', tone === 'success' && 'text-success')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-subtle">{hint}</p>}
      {onClick && <span className="mt-auto flex items-center gap-0.5 pt-2 text-xs font-medium text-primary opacity-70 transition-opacity group-hover:opacity-100">View <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>}
    </Tag>
  );
}

/** Small heading that groups related dashboard figures. */
export function SectionTitle({ icon, title, description, actions }: { icon?: ReactNode; title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-2">
      <div className="flex items-center gap-2">
        {icon && <span className="text-subtle [&>svg]:h-4 [&>svg]:w-4" aria-hidden>{icon}</span>}
        <div><h2 className="text-sm font-semibold">{title}</h2>{description && <p className="text-xs text-subtle">{description}</p>}</div>
      </div>
      {actions}
    </div>
  );
}

export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center gap-2 text-sm" aria-label="Pagination">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
      <span className="text-subtle">Page {page} of {pages}</span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
    </nav>
  );
}

export interface ColumnDef<T> { key: string; header: string; cell?: (row: T) => ReactNode; align?: 'right'; className?: string; sortable?: boolean }
export function DataTable<T extends Record<string, any> = any>({ columns, rows, loading, onRowClick, sort, onSort, empty }: { columns: ColumnDef<T>[]; rows: T[]; loading?: boolean; onRowClick?: (r: T) => void; sort?: { field: string; dir: 'asc' | 'desc' }; onSort?: (field: string) => void; empty?: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-sm">
        <thead className="border-b border-border bg-muted/50 text-xs text-subtle">
          <tr>{columns.map((c) => (
            <th key={c.key} scope="col" className={cn('whitespace-nowrap px-3 py-2 text-left font-medium', c.align === 'right' && 'text-right')} aria-sort={sort?.field === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
              {c.sortable && onSort ? <button className="hover:text-fg" onClick={() => onSort(c.key)}>{c.header}{sort?.field === c.key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}</button> : c.header}
            </th>
          ))}</tr>
        </thead>
        <tbody>
          {loading ? Array.from({ length: 6 }).map((_, i) => <tr key={i} className="border-b border-border last:border-0">{columns.map((c) => <td key={c.key} className="px-3 py-2.5"><Skeleton className="h-4 w-full" /></td>)}</tr>)
            : rows.length === 0 ? <tr><td colSpan={columns.length}>{empty ?? <EmptyState title="Nothing here yet" />}</td></tr>
            : rows.map((r, i) => (
              <tr key={(r.id as string) ?? i} onClick={onRowClick ? () => onRowClick(r) : undefined} onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(r) : undefined} tabIndex={onRowClick ? 0 : undefined} className={cn('border-b border-border transition-colors duration-150 last:border-0', onRowClick && 'cursor-pointer hover:bg-muted/40 focus:bg-muted/40 focus:outline-none')}>
                {columns.map((c) => <td key={c.key} className={cn('px-3 py-2.5 align-top', c.align === 'right' && 'text-right tabular', c.className)}>{c.cell ? c.cell(r) : String((r as Record<string, unknown>)[c.key] ?? '—')}</td>)}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
