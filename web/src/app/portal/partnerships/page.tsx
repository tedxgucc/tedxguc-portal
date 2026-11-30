'use client';
// Partnerships: a database of companies and sponsor contacts. The Chairman, the
// Operations Curator and the Partnerships Executive see everything; Partnerships
// Associates add companies and see only the ones they added.
import { Download, Plus, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageTitle } from '@/components/Brand';
import { downloadCsv } from '@/components/portal/FinanceBits';
import { usePortal } from '@/components/portal/PortalContext';
import { useToast } from '@/components/Toast';
import { Button, Chip, EmptyState, Modal, Select, Skeleton, TextArea, TextInput } from '@/components/ui';
import { INDUSTRIES, partnershipsApi, type PartnerLead, type PartnerLeadInput } from '@/lib/api/partnerships';
import { fmtShortDate } from '@/lib/format';
import { canUsePartnerships, leadsPartnerships } from '@/lib/roles';

export default function PartnershipsPage() {
  const { me, memberName } = usePortal();
  const toast = useToast();
  const lead = leadsPartnerships(me);
  const [rows, setRows] = useState<PartnerLead[] | null>(null);
  const [q, setQ] = useState('');
  const [industry, setIndustry] = useState('');
  const [by, setBy] = useState('');
  const [editing, setEditing] = useState<PartnerLead | 'new' | null>(null);
  const load = useCallback(() => partnershipsApi.list().then(setRows).catch((e) => { setRows([]); toast('bad', 'Couldn’t load.', (e as Error).message); }), [toast]);
  useEffect(() => { if (canUsePartnerships(me)) load(); }, [load, me]);

  const who = (id: string | null) => (!id ? 'Former member' : id === me.id || id === 'me' ? 'You' : memberName(id));
  const adders = useMemo(() => [...new Set((rows ?? []).map((r) => r.created_by ?? ''))], [rows]);
  const shown = useMemo(() => (rows ?? []).filter((r) => (!industry || r.industry === industry) && (!by || (r.created_by ?? '') === by)
    && (!q.trim() || [r.company, r.contact_name, r.email, r.phone, r.industry, r.notes].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase())))), [rows, q, industry, by]);

  if (!canUsePartnerships(me)) return <EmptyState title="Partnerships team only">The Chairman, the Operations Curator and the Partnerships team use this space.</EmptyState>;

  const exportCsv = () => downloadCsv('partnerships', ['Sponsor', 'Industry', 'Contact', 'Role', 'Phone', 'Email', 'Links', 'Notes', 'Added by', 'Added'],
    shown.map((r) => [r.company, r.industry, r.contact_name, r.contact_role, r.phone, r.email, r.links, r.notes, who(r.created_by), r.created_at.slice(0, 10)]));

  return (
    <>
      <PageTitle label="Partnerships" title={lead ? 'Sponsors database' : 'My sponsors'} />
      {!lead && <p className="text-body text-ink-2 mb-s5 max-w-[640px]">Add the sponsors you reach out to. You see the ones you added; your Executive and Curator see everyone’s.</p>}
      <div className="grid gap-s4">
        <div className="flex flex-wrap items-end gap-s3">
          <Button onClick={() => setEditing('new')}><Plus aria-hidden="true" />Add sponsor</Button>
          <div className="min-w-[220px] flex-1 max-w-[360px] relative"><TextInput label="Search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sponsor, contact, phone…" /><Search size={16} className="absolute right-[14px] bottom-[14px] text-ink-3" aria-hidden="true" /></div>
          <div className="min-w-[200px]"><Select label="Industry" value={industry} onChange={(e) => setIndustry(e.target.value)}>
            <option value="">All industries</option>{INDUSTRIES.map((g) => <option key={g} value={g}>{g} ({(rows ?? []).filter((r) => r.industry === g).length})</option>)}
          </Select></div>
          {lead && adders.length > 1 && <div className="min-w-[180px]"><Select label="Added by" value={by} onChange={(e) => setBy(e.target.value)}>
            <option value="">Everyone</option>{adders.map((id) => <option key={id} value={id}>{who(id || null)}</option>)}
          </Select></div>}
          {lead && !!shown.length && <Button variant="secondary" small onClick={exportCsv}><Download size={16} aria-hidden="true" />CSV</Button>}
        </div>
        {rows === null ? <Skeleton h={220} /> : !shown.length ? (
          <EmptyState title={rows.length ? 'No one matches.' : 'No sponsors yet.'}>{rows.length ? 'Try another search or filter.' : 'Add the first sponsor you’re talking to.'}</EmptyState>
        ) : (
          <ul className="grid gap-s2">
            {shown.map((r) => (
              <li key={r.id}>
                <button type="button" className="tx-card w-full text-left grid gap-s2 cursor-pointer" style={{ padding: '14px 16px' }} onClick={() => setEditing(r)}>
                  <span className="flex flex-wrap items-center gap-s2"><span className="font-semibold">{r.company}</span>{r.industry && <Chip kind="soft">{r.industry}</Chip>}</span>
                  {(r.contact_name || r.phone || r.email) && <span className="text-body-sm text-ink-2">{[r.contact_name && (r.contact_role ? `${r.contact_name} (${r.contact_role})` : r.contact_name), r.phone, r.email].filter(Boolean).join(' · ')}</span>}
                  <span className="text-caption text-ink-3">{[lead ? `Added by ${who(r.created_by)}` : null, fmtShortDate(r.created_at)].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {editing && <LeadModal row={editing === 'new' ? null : editing} canDelete={lead} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </>
  );
}

const EMPTY: PartnerLeadInput = { company: '', industry: null, contact_name: null, contact_role: null, phone: null, email: null, links: null, notes: null };

function LeadModal({ row, canDelete, onClose, onSaved }: { row: PartnerLead | null; canDelete: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<PartnerLeadInput>(row ?? EMPTY);
  const [busy, setBusy] = useState<'save' | 'del' | null>(null);
  const set = (k: keyof PartnerLeadInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const clean = (v: string | null | undefined) => (v ?? '').trim() || null;
  const save = async () => {
    if (!f.company.trim()) { toast('bad', 'Add the sponsor name.'); return; }
    setBusy('save');
    try {
      await partnershipsApi.save({ id: row?.id, company: f.company.trim(), industry: clean(f.industry), contact_name: clean(f.contact_name), contact_role: clean(f.contact_role),
        phone: clean(f.phone), email: clean(f.email)?.toLowerCase() ?? null, links: clean(f.links), notes: clean(f.notes) });
      toast('ok', row ? 'Saved.' : 'Sponsor added.'); onSaved();
    } catch (e) { toast('bad', 'Not saved.', (e as Error).message); } finally { setBusy(null); }
  };
  const remove = async () => {
    if (!row || !confirm(`Delete ${row.company}? This can’t be undone.`)) return;
    setBusy('del');
    try { await partnershipsApi.remove(row.id); toast('ok', 'Deleted.'); onSaved(); }
    catch (e) { toast('bad', 'Not deleted.', (e as Error).message); } finally { setBusy(null); }
  };
  return (
    <Modal open onClose={onClose} title={row ? row.company : 'Add a sponsor'}
      actions={<>{row && canDelete && <Button variant="danger" onClick={remove} loading={busy === 'del'}><Trash2 size={16} aria-hidden="true" />Delete</Button>}<Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy === 'save'}>Save</Button></>}>
      <div className="grid gap-s4">
        <div className="grid gap-s4 sm:grid-cols-2">
          <TextInput label="Sponsor (brand)" value={f.company} onChange={set('company')} />
          <Select label="Industry" value={f.industry ?? ''} onChange={set('industry')}>
            <option value="">Not set</option>{INDUSTRIES.map((g) => <option key={g} value={g}>{g}</option>)}
          </Select>
          <TextInput label="Contact person" value={f.contact_name ?? ''} onChange={set('contact_name')} />
          <TextInput label="Their role" value={f.contact_role ?? ''} onChange={set('contact_role')} placeholder="e.g. Marketing Manager" />
          <TextInput label="Phone / WhatsApp" type="tel" value={f.phone ?? ''} onChange={set('phone')} />
          <TextInput label="Email" type="email" value={f.email ?? ''} onChange={set('email')} />
        </div>
        <TextInput label="Links (website, Instagram, LinkedIn)" value={f.links ?? ''} onChange={set('links')} />
        <TextArea label="Notes" rows={4} value={f.notes ?? ''} onChange={set('notes')} placeholder="What you talked about, what they’re interested in, when to follow up…" />
      </div>
    </Modal>
  );
}
