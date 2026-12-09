import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Megaphone, Search } from 'lucide-react';
import { get, put } from '@/lib/api';
import { Badge, Button, Card, EmptyState, Input, Spinner, statusTone } from '@/components/ui';
import { cn } from '@/lib/utils';
import { campaignColor } from '@/lib/campaignColor';

interface CampaignRow { id: number; code: string; name: string; status: string; kind: string; color?: string | null; offerGroup?: string | null }

/** Shows which sales campaigns offer this package, and lets managers connect or disconnect them. */
export function PackageCampaigns({ packageId }: { packageId: number }) {
  const qc = useQueryClient();
  const key = ['package-campaigns', packageId];
  const q = useQuery({ queryKey: key, queryFn: () => get<{ data: { linked: CampaignRow[]; available: CampaignRow[]; canEdit: boolean } }>(`/packages/${packageId}/campaigns`) });
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const d = q.data?.data;
  useEffect(() => { if (d && !editing) setSelected(new Set(d.linked.map((c) => c.id))); }, [d, editing]);

  const options = useMemo(() => {
    if (!d) return [];
    // Linked campaigns stay listed even if archived, so they can be disconnected.
    const all = [...d.available, ...d.linked.filter((l) => !d.available.some((a) => a.id === l.id))];
    const t = filter.trim().toLowerCase();
    return t ? all.filter((c) => `${c.code} ${c.name}`.toLowerCase().includes(t)) : all;
  }, [d, filter]);

  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const save = async () => {
    setSaving(true);
    try {
      await put(`/packages/${packageId}/campaigns`, { campaignIds: [...selected] });
      toast.success('Campaigns updated');
      setEditing(false);
      await qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ['campaign'] });
      qc.invalidateQueries({ queryKey: ['package-campaign-links'] });
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <Card
      title={<span className="flex items-center gap-1.5"><Megaphone className="h-4 w-4" aria-hidden />Campaigns</span>}
      description="Sales campaigns that offer this package"
      actions={d?.canEdit && !editing ? <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{d.linked.length ? 'Change' : 'Connect to campaign'}</Button> : undefined}
    >
        {q.isLoading ? <Spinner /> : !d ? null : !editing ? (
          !d.linked.length ? <EmptyState title="Not offered in any campaign" body={d.canEdit ? 'Connect this package to a campaign so sales reps can offer it.' : undefined} icon={<Megaphone className="h-6 w-6" />} /> : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {d.linked.map((c) => (
                <li key={c.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: campaignColor(c) }} aria-hidden />
                  <Link to={`/campaigns/${c.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{c.name}</Link>
                  <span className="hidden text-xs text-subtle sm:inline">{c.code}</span>
                  {c.offerGroup && <Badge>Offer {c.offerGroup}</Badge>}
                  <Badge tone={statusTone(c.status)}>{c.status}</Badge>
                </li>
              ))}
            </ul>
          )
        ) : (
          <div className="space-y-3">
            <div className="relative"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden /><Input className="pl-8" placeholder="Search campaigns…" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search campaigns" /></div>
            {!options.length ? <p className="py-4 text-center text-sm text-subtle">No campaigns found.</p> : (
              <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border">
                {options.map((c) => (
                  <li key={c.id}>
                    <label className={cn('flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted', selected.has(c.id) && 'bg-primary/5')}>
                      <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: campaignColor(c) }} aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{c.name} <span className="text-xs text-subtle">{c.code}</span></span>
                      <Badge tone={statusTone(c.status)}>{c.status}</Badge>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-subtle">{selected.size} selected</span>
              <span className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button><Button size="sm" loading={saving} onClick={save}>Save campaigns</Button></span>
            </div>
          </div>
        )}
    </Card>
  );
}
