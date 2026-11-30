'use client';
// Talks workspace: the speaker database, calls for speakers, other events and
// contacts. Chairman, Talks Curator and Talks Executives only.
import { Copy, Download, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageTitle } from '@/components/Brand';
import { downloadCsv } from '@/components/portal/FinanceBits';
import { usePortal } from '@/components/portal/PortalContext';
import { useToast } from '@/components/Toast';
import { Button, Check2, Chip, EmptyState, Modal, Segmented, Select, Skeleton, TextArea, TextInput } from '@/components/ui';
import { api } from '@/lib/api';
import {
  isOpen, STANDARD_QUESTIONS, STATUS_LABEL, talksApi,
  type CallQuestion, type SpeakerCall, type SpeakerSource, type SpeakerStatus, type TalkContact, type TalkEvent, type TalkSpeaker, GENRES } from '@/lib/api/talks';
import { BASE_PATH } from '@/lib/env';
import { fmtDate, fmtShortDate, fromLocalInput, toLocalInput } from '@/lib/format';
import { canUseTalks } from '@/lib/roles';
import type { TxEvent } from '@/lib/types';

type Tab = 'speakers' | 'calls' | 'events' | 'contacts';
const STATUSES = Object.keys(STATUS_LABEL) as SpeakerStatus[];
const statusKind = (s: SpeakerStatus) => (s === 'confirmed' || s === 'spoke' ? 'ok' : s === 'declined' ? 'void' : s === 'new' ? 'pending' : 'soft');

export default function TalksPage() {
  const { me } = usePortal();
  const [tab, setTab] = useState<Tab>('speakers');
  if (!canUseTalks(me)) return <EmptyState title="Talks is for the Talks team">The Chairman, the Talks Curator and the Talks Executives use this space.</EmptyState>;
  const titles: Record<Tab, string> = { speakers: 'Speakers', calls: 'Calls for speakers', events: 'Events', contacts: 'Contacts' };
  return (
    <>
      <PageTitle label="Talks" title={titles[tab]} />
      <div className="mb-s5 overflow-x-auto -mx-s4 px-s4"><div className="min-w-[440px] max-w-[640px]">
        <Segmented label="Talks view" value={tab} onChange={setTab} options={[{ value: 'speakers', label: 'Speakers' }, { value: 'calls', label: 'Calls' }, { value: 'events', label: 'Events' }, { value: 'contacts', label: 'Contacts' }]} />
      </div></div>
      {tab === 'speakers' && <SpeakersTab />}
      {tab === 'calls' && <CallsTab />}
      {tab === 'events' && <EventsTab />}
      {tab === 'contacts' && <ContactsTab />}
    </>
  );
}

function useRows<T>(table: Parameters<typeof talksApi.list>[0]) {
  const [rows, setRows] = useState<T[] | null>(null);
  const load = useCallback(() => talksApi.list<T>(table).then(setRows).catch(() => setRows([])), [table]);
  useEffect(() => { load(); }, [load]);
  return { rows, load };
}

// ---------------------------------------------------------------- Speakers
function SpeakersTab() {
  const { rows, load } = useRows<TalkSpeaker>('talk_speakers');
  const { rows: calls } = useRows<SpeakerCall>('speaker_calls');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | SpeakerStatus>('');
  const [genre, setGenre] = useState('');
  const [editing, setEditing] = useState<TalkSpeaker | 'new' | null>(null);
  const shown = useMemo(() => (rows ?? []).filter((r) => (!status || r.status === status) && (!genre || r.field === genre)
    && (!q.trim() || [r.name, r.topic, r.email, r.organization, r.field].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase())))), [rows, q, status, genre]);
  const counts = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, (rows ?? []).filter((r) => r.status === s).length])), [rows]);
  const exportCsv = () => downloadCsv('talks-speakers', ['Name', 'Email', 'Phone', 'Organization', 'Topic', 'Genre', 'Source', 'Status', 'Score', 'Idea', 'Why', 'About TEDx', 'Video', 'Notes', 'Added'],
    shown.map((r) => [r.name, r.email, r.phone, r.organization, r.topic, r.field, r.source, STATUS_LABEL[r.status], r.score, r.answers.idea ?? '', r.answers.why ?? '', r.answers.tedx ?? '', r.video_url, r.notes, r.created_at.slice(0, 10)]));
  return (
    <div className="grid gap-s4">
      <div className="flex flex-wrap items-end gap-s3">
        <Button onClick={() => setEditing('new')}><Plus aria-hidden="true" />Add speaker</Button>
        <div className="min-w-[220px] flex-1 max-w-[360px] relative"><TextInput label="Search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, topic, email…" /><Search size={16} className="absolute right-[14px] bottom-[14px] text-ink-3" aria-hidden="true" /></div>
        <div className="min-w-[180px]"><Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as SpeakerStatus | '')}>
          <option value="">All ({rows?.length ?? 0})</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]} ({counts[s] ?? 0})</option>)}
        </Select></div>
        <div className="min-w-[200px]"><Select label="Genre" value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="">All genres</option>{GENRES.map((g) => <option key={g} value={g}>{g} ({(rows ?? []).filter((r) => r.field === g).length})</option>)}
        </Select></div>
        {!!shown.length && <Button variant="secondary" small onClick={exportCsv}><Download size={16} aria-hidden="true" />CSV</Button>}
      </div>
      {rows === null ? <Skeleton h={220} /> : !shown.length ? <EmptyState title={rows.length ? 'No speakers match.' : 'No speakers yet.'}>{rows.length ? 'Try another search or status.' : 'Add speakers you find, or open a call for speakers and applications land here.'}</EmptyState> : (
        <ul className="grid gap-s2">
          {shown.map((r) => (
            <li key={r.id}>
              <button type="button" className="tx-card w-full text-left grid gap-s2 cursor-pointer" style={{ padding: '14px 16px' }} onClick={() => setEditing(r)}>
                <span className="flex flex-wrap items-center justify-between gap-s2">
                  <span className="font-semibold">{r.name}</span>
                  <span className="flex flex-wrap gap-s1">{r.field && <Chip kind="soft">{r.field}</Chip>}<Chip kind={statusKind(r.status)}>{STATUS_LABEL[r.status]}</Chip>{r.published_speaker_id && <Chip kind="ok">On the site</Chip>}</span>
                </span>
                <span className="text-body-sm text-ink-2">{r.topic ?? 'No topic yet'}</span>
                <span className="text-caption text-ink-3">{[r.source === 'applied' ? `Applied${r.call_id ? ` · ${calls?.find((c) => c.id === r.call_id)?.title ?? 'a call'}` : ''}` : r.source === 'referred' ? 'Referred' : 'Scouted', r.organization, r.score != null ? `Score ${r.score}/5` : null, fmtShortDate(r.created_at)].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <SpeakerModal row={editing === 'new' ? null : editing} calls={calls ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function SpeakerModal({ row, calls, onClose, onSaved }: { row: TalkSpeaker | null; calls: SpeakerCall[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<TalkSpeaker>>(row ?? { source: 'scouted', status: 'new', answers: {} });
  const [events, setEvents] = useState<TxEvent[]>([]);
  const [eventId, setEventId] = useState(row?.event_id ?? '');
  const [busy, setBusy] = useState<'save' | 'pub' | 'del' | null>(null);
  useEffect(() => { api.listEvents('all').then(setEvents).catch(() => {}); }, []);
  const set = (k: keyof TalkSpeaker) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const call = calls.find((c) => c.id === row?.call_id);
  const questions = [...STANDARD_QUESTIONS, ...(call?.questions ?? [])];

  const save = async () => {
    if (!f.name?.trim()) { toast('bad', 'Add a name.'); return; }
    setBusy('save');
    try {
      const score = f.score === null || f.score === undefined || String(f.score) === '' ? null : Math.max(0, Math.min(5, Number(f.score)));
      await talksApi.save<TalkSpeaker>('talk_speakers', {
        id: row?.id, name: f.name.trim(), email: f.email?.trim().toLowerCase() || null, phone: f.phone?.trim() || null, organization: f.organization?.trim() || null,
        topic: f.topic?.trim() || null, field: f.field?.trim() || null, links: f.links?.trim() || null, bio: f.bio?.trim() || null, photo_url: f.photo_url?.trim() || null,
        video_url: f.video_url?.trim() || null, source: f.source, status: f.status, score, notes: f.notes?.trim() || null,
      });
      toast('ok', row ? 'Saved.' : 'Speaker added.'); onSaved();
    } catch (e) { toast('bad', 'Not saved.', (e as Error).message); } finally { setBusy(null); }
  };
  const publish = async () => {
    if (!row || !eventId) { toast('bad', 'Pick the event first.'); return; }
    setBusy('pub');
    try { await talksApi.publish(row.id, eventId); toast('ok', 'On the site.', 'Their speaker card shows on the event page. Add a photo and bio here to complete it.'); onSaved(); }
    catch (e) { toast('bad', 'Not published.', (e as Error).message); } finally { setBusy(null); }
  };
  const remove = async () => {
    if (!row || !confirm(`Delete ${row.name} from the speaker database? This can't be undone.`)) return;
    setBusy('del');
    try { await talksApi.remove('talk_speakers', row.id); toast('ok', 'Deleted.'); onSaved(); }
    catch (e) { toast('bad', 'Not deleted.', (e as Error).message); } finally { setBusy(null); }
  };

  return (
    <Modal open onClose={onClose} title={row ? row.name : 'Add a speaker'}
      actions={<>{row && <Button variant="danger" onClick={remove} loading={busy === 'del'}><Trash2 size={16} aria-hidden="true" />Delete</Button>}<Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy === 'save'}>Save</Button></>}>
      <div className="grid gap-s4">
        <div className="grid gap-s4 sm:grid-cols-2">
          <TextInput label="Name" value={f.name ?? ''} onChange={set('name')} />
          <TextInput label="Topic / talk idea" value={f.topic ?? ''} onChange={set('topic')} />
          <TextInput label="Email" type="email" value={f.email ?? ''} onChange={set('email')} />
          <TextInput label="Phone / WhatsApp" type="tel" value={f.phone ?? ''} onChange={set('phone')} />
          <TextInput label="University / work" value={f.organization ?? ''} onChange={set('organization')} />
          <Select label="Genre" value={f.field ?? ''} onChange={set('field')}>
            <option value="">Not set</option>{GENRES.map((g) => <option key={g} value={g}>{g}</option>)}
            {f.field && !GENRES.includes(f.field) && <option value={f.field}>{f.field}</option>}
          </Select>
          <Select label="Status" value={f.status} onChange={set('status')}>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select>
          <Select label="Source" value={f.source} onChange={set('source')}>
            {(['applied', 'referred', 'scouted'] as SpeakerSource[]).map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </Select>
          <TextInput label="Score (0–5)" type="number" min={0} max={5} step={0.5} value={f.score ?? ''} onChange={set('score')} />
          <TextInput label="Links (LinkedIn, Instagram…)" value={f.links ?? ''} onChange={set('links')} />
        </div>
        <TextInput label="Video link (Google Drive)" value={f.video_url ?? ''} onChange={set('video_url')} placeholder="https://drive.google.com/…" />
        {f.video_url && <a className="tx-link text-body-sm inline-flex items-center gap-s1" href={f.video_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true" />Open the video</a>}
        {row && Object.keys(row.answers ?? {}).length > 0 && (
          <div className="tx-card grid gap-s3" style={{ background: 'var(--surface-2)' }}>
            <span className="tx-label">Their application{call ? ` · ${call.title}` : ''}</span>
            {questions.filter((qq) => row.answers[qq.id]).map((qq) => <div key={qq.id}><div className="text-caption text-ink-3">{qq.label}</div><p className="text-body-sm whitespace-pre-line">{row.answers[qq.id]}</p></div>)}
          </div>
        )}
        <TextArea label="Team notes" rows={3} value={f.notes ?? ''} onChange={set('notes')} />
        <details>
          <summary className="cursor-pointer font-semibold text-body-sm">Public profile (for the site)</summary>
          <div className="grid gap-s4 mt-s3">
            <TextArea label="Short bio" rows={3} value={f.bio ?? ''} onChange={set('bio')} />
            <TextInput label="Photo link" value={f.photo_url ?? ''} onChange={set('photo_url')} placeholder="https://…" />
            {row && <div className="grid gap-s3 sm:grid-cols-[minmax(0,1fr)_auto] items-end">
              <Select label="Show on this event's page" value={eventId} onChange={(e) => setEventId(e.target.value)}>
                <option value="">Choose an event</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title} · {fmtDate(e.starts_at)}</option>)}
              </Select>
              <Button variant="secondary" onClick={publish} loading={busy === 'pub'}>{row.published_speaker_id ? 'Update on site' : 'Publish to site'}</Button>
            </div>}
            {row && <p className="text-caption text-ink-3">Save first if you changed the bio or photo, then publish.</p>}
          </div>
        </details>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Calls
function CallsTab() {
  const toast = useToast();
  const { rows, load } = useRows<SpeakerCall>('speaker_calls');
  const { rows: speakers } = useRows<TalkSpeaker>('talk_speakers');
  const [editing, setEditing] = useState<SpeakerCall | 'new' | null>(null);
  const state = (c: SpeakerCall) => !c.is_public ? <Chip kind="soft">Hidden</Chip> : isOpen(c) ? <Chip kind="ok">Open on the site</Chip> : Date.parse(c.opens_at) > Date.now() ? <Chip kind="pending">Opens {fmtShortDate(c.opens_at)}</Chip> : <Chip kind="void">Closed</Chip>;
  const copy = () => { navigator.clipboard?.writeText(`${location.origin}${BASE_PATH}/speak/`); toast('ok', 'Link copied.', 'Share it anywhere. It shows the call while it’s open.'); };
  return (
    <div className="grid gap-s4">
      <div className="flex flex-wrap gap-s3"><Button onClick={() => setEditing('new')}><Plus aria-hidden="true" />New call</Button><Button variant="secondary" onClick={copy}><Copy size={16} aria-hidden="true" />Copy apply link</Button></div>
      <p className="text-caption text-ink-3 -mt-s2">A call shows on the site (an “Apply to speak” page and a homepage notice) only while it’s <b>visible</b> and between its open and close dates. Every applicant answers: what their idea is about, why they’re applying, what they know about TEDx, and a Google Drive link to a video describing their idea.</p>
      {rows === null ? <Skeleton h={160} /> : !rows.length ? <EmptyState title="No calls yet.">Create one to collect speaker applications from the site.</EmptyState> : (
        <ul className="grid gap-s2">
          {rows.map((c) => (
            <li key={c.id} className="tx-card grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-s3 items-center" style={{ padding: '14px 16px' }}>
              <span className="grid min-w-0"><span className="font-semibold">{c.title}</span>
                <span className="text-caption text-ink-3">{fmtDate(c.opens_at)} – {fmtDate(c.closes_at)} · {(speakers ?? []).filter((s) => s.call_id === c.id).length} applications</span></span>
              <span className="flex flex-wrap items-center gap-s2">{state(c)}<Button small variant="secondary" onClick={() => setEditing(c)}>Edit</Button></span>
            </li>
          ))}
        </ul>
      )}
      {editing && <CallModal row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function CallModal({ row, onClose, onSaved }: { row: SpeakerCall | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(row?.title ?? '');
  const [intro, setIntro] = useState(row?.intro ?? '');
  const [opens, setOpens] = useState(row ? toLocalInput(row.opens_at) : toLocalInput(new Date().toISOString()));
  const [closes, setCloses] = useState(row ? toLocalInput(row.closes_at) : '');
  const [visible, setVisible] = useState(row?.is_public ?? false);
  const [questions, setQuestions] = useState<CallQuestion[]>(row?.questions ?? []);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!title.trim() || !opens || !closes || closes <= opens) { toast('bad', 'Add a title, and a close date after the open date.'); return; }
    setBusy(true);
    try {
      await talksApi.save<SpeakerCall>('speaker_calls', { id: row?.id, title: title.trim(), intro: intro.trim() || null, opens_at: fromLocalInput(opens), closes_at: fromLocalInput(closes), is_public: visible, questions: questions.filter((q) => q.label.trim()).map((q) => ({ ...q, label: q.label.trim() })) });
      toast('ok', 'Call saved.', visible ? 'It shows on the site between its dates.' : 'Hidden: turn on “Show on the site” when you’re ready.'); onSaved();
    } catch (e) { toast('bad', 'Not saved.', (e as Error).message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!row || !window.confirm(`Delete “${row.title}”? It disappears from the site. Applicants already in Speakers are kept.`)) return;
    setBusy(true);
    try { await talksApi.remove('speaker_calls', row.id); toast('ok', 'Call deleted.'); onSaved(); }
    catch (e) { toast('bad', 'Not deleted.', (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={row ? 'Edit call' : 'New call for speakers'}
      actions={<>{row && <Button variant="danger" onClick={remove} disabled={busy} className="mr-auto"><Trash2 size={16} aria-hidden="true" />Delete</Button>}<Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></>}>
      <div className="grid gap-s4">
        <TextInput label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Call for speakers · Spring 2027" />
        <TextArea label="Intro shown on the site (optional)" rows={3} value={intro} onChange={(e) => setIntro(e.target.value)} placeholder="What kind of ideas you’re looking for, the event date, what happens next." />
        <div className="grid gap-s4 sm:grid-cols-2">
          <TextInput label="Opens" type="datetime-local" value={opens} onChange={(e) => setOpens(e.target.value)} />
          <TextInput label="Closes" type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} />
        </div>
        <Check2 checked={visible} onChange={(e) => setVisible(e.target.checked)} label={<><b>Show on the site</b> between these dates</>} />
        <div className="grid gap-s2">
          <span className="tx-label">Questions</span>
          <ul className="grid gap-s1 text-body-sm text-ink-2">{STANDARD_QUESTIONS.map((q) => <li key={q.id}>• {q.label} <span className="text-ink-3">(always asked)</span></li>)}<li>• Google Drive link to a video describing their idea <span className="text-ink-3">(always asked)</span></li></ul>
          {questions.map((q, i) => (
            <div key={q.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-s2 items-end">
              <TextInput label={`Extra question ${i + 1}`} value={q.label} onChange={(e) => setQuestions((xs) => xs.map((x) => x.id === q.id ? { ...x, label: e.target.value } : x))} />
              <label className="tx-check pb-s3"><input type="checkbox" checked={q.required} onChange={(e) => setQuestions((xs) => xs.map((x) => x.id === q.id ? { ...x, required: e.target.checked } : x))} /><span>Required</span></label>
              <button type="button" className="tx-iconbtn mb-s1" aria-label="Remove question" onClick={() => setQuestions((xs) => xs.filter((x) => x.id !== q.id))}><Trash2 size={16} /></button>
            </div>
          ))}
          <Button small variant="secondary" className="justify-self-start" onClick={() => setQuestions((xs) => [...xs, { id: 'q' + Date.now().toString(36), label: '', required: false }])}><Plus size={16} aria-hidden="true" />Add a question</Button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Events & contacts
const EVENT_STATUS = { idea: 'Idea', contacted: 'Contacted', confirmed: 'Confirmed', done: 'Done', declined: 'Declined' } as const;
const EVENT_KIND = { event: 'Event', conference: 'Conference', venue: 'Venue', other: 'Other' } as const;

function EventsTab() {
  const { rows, load } = useRows<TalkEvent>('talk_events');
  const [editing, setEditing] = useState<TalkEvent | 'new' | null>(null);
  return (
    <div className="grid gap-s4">
      <Button className="justify-self-start" onClick={() => setEditing('new')}><Plus aria-hidden="true" />Add event</Button>
      <p className="text-caption text-ink-3 -mt-s2">Other events, conferences and venues: where you scout speakers, where your speakers could speak, and who to talk to there.</p>
      {rows === null ? <Skeleton h={160} /> : !rows.length ? <EmptyState title="No events yet." /> : (
        <ul className="grid gap-s2">{rows.map((r) => (
          <li key={r.id}><button type="button" className="tx-card w-full text-left grid gap-s1 cursor-pointer" style={{ padding: '14px 16px' }} onClick={() => setEditing(r)}>
            <span className="flex flex-wrap items-center justify-between gap-s2"><span className="font-semibold">{r.name}</span><Chip kind={r.status === 'confirmed' || r.status === 'done' ? 'ok' : r.status === 'declined' ? 'void' : 'soft'}>{EVENT_STATUS[r.status]}</Chip></span>
            <span className="text-caption text-ink-3">{[EVENT_KIND[r.kind], r.starts_on ? fmtDate(r.starts_on) : null, r.place, r.contact_name ? `Contact: ${r.contact_name}` : null].filter(Boolean).join(' · ')}</span>
          </button></li>
        ))}</ul>
      )}
      {editing && <SimpleModal<TalkEvent> table="talk_events" title={editing === 'new' ? 'Add an event' : 'Edit event'} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }}
        fields={[['name', 'Name'], ['kind', 'Type', EVENT_KIND], ['status', 'Status', EVENT_STATUS], ['starts_on', 'Date', 'date'], ['place', 'Place'], ['link', 'Link'], ['contact_name', 'Contact name'], ['contact_phone', 'Contact phone'], ['contact_email', 'Contact email'], ['notes', 'Notes', 'area']]} defaults={{ kind: 'event', status: 'idea' }} />}
    </div>
  );
}

function ContactsTab() {
  const { rows, load } = useRows<TalkContact>('talk_contacts');
  const [editing, setEditing] = useState<TalkContact | 'new' | null>(null);
  const [q, setQ] = useState('');
  const shown = (rows ?? []).filter((r) => !q.trim() || [r.name, r.role, r.organization, r.email].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <div className="grid gap-s4">
      <div className="flex flex-wrap items-end gap-s3"><Button onClick={() => setEditing('new')}><Plus aria-hidden="true" />Add contact</Button><div className="min-w-[220px] max-w-[320px] flex-1"><TextInput label="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      {rows === null ? <Skeleton h={160} /> : !shown.length ? <EmptyState title={rows.length ? 'No contacts match.' : 'No contacts yet.'}>Coaches, organizers, agencies, past speakers: everyone the Talks team works with.</EmptyState> : (
        <ul className="grid gap-s2 sm:grid-cols-2">{shown.map((r) => (
          <li key={r.id}><button type="button" className="tx-card w-full text-left grid gap-s1 cursor-pointer h-full" style={{ padding: '14px 16px' }} onClick={() => setEditing(r)}>
            <span className="font-semibold">{r.name}</span>
            <span className="text-body-sm text-ink-2">{[r.role, r.organization].filter(Boolean).join(' · ') || '—'}</span>
            <span className="text-caption text-ink-3 [overflow-wrap:anywhere]">{[r.phone, r.email, r.last_contacted ? `Last contact ${fmtShortDate(r.last_contacted)}` : null].filter(Boolean).join(' · ')}</span>
          </button></li>
        ))}</ul>
      )}
      {editing && <SimpleModal<TalkContact> table="talk_contacts" title={editing === 'new' ? 'Add a contact' : 'Edit contact'} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }}
        fields={[['name', 'Name'], ['role', 'Role', undefined, 'e.g. Speaker coach'], ['organization', 'Organization'], ['phone', 'Phone'], ['email', 'Email'], ['last_contacted', 'Last contacted', 'date'], ['notes', 'Notes', 'area']]} />}
    </div>
  );
}

type Field = [key: string, label: string, kind?: Record<string, string> | 'date' | 'area', placeholder?: string];
function SimpleModal<T extends { id: string }>({ table, title, row, fields, defaults = {}, onClose, onSaved }: { table: 'talk_events' | 'talk_contacts'; title: string; row: T | null; fields: Field[]; defaults?: Record<string, string>; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Record<string, string>>(() => ({ ...defaults, ...Object.fromEntries(Object.entries(row ?? {}).map(([k, v]) => [k, v == null ? '' : String(v)])) }));
  const [busy, setBusy] = useState<'save' | 'del' | null>(null);
  const save = async () => {
    if (!f.name?.trim()) { toast('bad', 'Add a name.'); return; }
    setBusy('save');
    try {
      const out: Record<string, string | null> = {};
      for (const [k] of fields) out[k] = f[k]?.trim() ? f[k].trim() : null;
      await talksApi.save(table, { ...(out as Partial<T>), id: row?.id });
      toast('ok', 'Saved.'); onSaved();
    } catch (e) { toast('bad', 'Not saved.', (e as Error).message); } finally { setBusy(null); }
  };
  const remove = async () => {
    if (!row || !confirm('Delete this? It can’t be undone.')) return;
    setBusy('del');
    try { await talksApi.remove(table, row.id); toast('ok', 'Deleted.'); onSaved(); } catch (e) { toast('bad', 'Not deleted.', (e as Error).message); } finally { setBusy(null); }
  };
  return (
    <Modal open onClose={onClose} title={title}
      actions={<>{row && <Button variant="danger" onClick={remove} loading={busy === 'del'}><Trash2 size={16} aria-hidden="true" />Delete</Button>}<Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy === 'save'}>Save</Button></>}>
      <div className="grid gap-s4 sm:grid-cols-2">
        {fields.map(([k, label, kind, ph]) => {
          const v = f[k] ?? '';
          const on = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
          if (kind === 'area') return <div key={k} className="sm:col-span-2"><TextArea label={label} rows={3} value={v} onChange={on} /></div>;
          if (kind && typeof kind === 'object') return <Select key={k} label={label} value={v} onChange={on}>{Object.entries(kind).map(([val, l]) => <option key={val} value={val}>{l}</option>)}</Select>;
          return <TextInput key={k} label={label} type={kind === 'date' ? 'date' : k.includes('email') ? 'email' : 'text'} value={v.slice(0, kind === 'date' ? 10 : undefined)} onChange={on} placeholder={ph} />;
        })}
      </div>
    </Modal>
  );
}
