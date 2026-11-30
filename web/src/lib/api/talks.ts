// Talks workspace (migration 0067): speaker database, calls for speakers,
// other events and contacts. Chairman, Talks Curator and Talks Executives.
import { DEMO } from '../env';
import { db } from '../supabase';
import { friendly, toApiError } from './errors';
import { ApiError } from './types';

export type SpeakerStatus = 'new' | 'shortlisted' | 'interview' | 'coaching' | 'confirmed' | 'spoke' | 'declined';
export type SpeakerSource = 'applied' | 'referred' | 'scouted';
export type CallQuestion = { id: string; label: string; required: boolean };
export type SpeakerCall = { id: string; title: string; intro: string | null; opens_at: string; closes_at: string; is_public: boolean; questions: CallQuestion[]; created_at: string };
export type TalkSpeaker = {
  id: string; call_id: string | null; name: string; email: string | null; phone: string | null; organization: string | null;
  topic: string | null; field: string | null; links: string | null; bio: string | null; photo_url: string | null; video_url: string | null;
  source: SpeakerSource; status: SpeakerStatus; answers: Record<string, string>; score: number | null; notes: string | null;
  event_id: string | null; published_speaker_id: string | null; created_at: string;
};
export type TalkEvent = { id: string; name: string; kind: 'event' | 'conference' | 'venue' | 'other'; starts_on: string | null; place: string | null; link: string | null; contact_name: string | null; contact_phone: string | null; contact_email: string | null; status: 'idea' | 'contacted' | 'confirmed' | 'done' | 'declined'; notes: string | null; created_at: string };
export type TalkContact = { id: string; name: string; role: string | null; organization: string | null; phone: string | null; email: string | null; notes: string | null; last_contacted: string | null; created_at: string };
export type SpeakApplication = { call_id: string; name: string; email: string; phone: string; organization: string; topic: string; answers: Record<string, string>; video_url: string; consent: boolean; turnstile_token?: string };

export const STANDARD_QUESTIONS: CallQuestion[] = [
  { id: 'idea', label: 'What is your idea about?', required: true },
  { id: 'why', label: 'Why are you applying to speak at TEDxGUC?', required: true },
  { id: 'tedx', label: 'What do you know about TEDx?', required: true },
];
// TEDx talk genres (saved in talk_speakers.field).
export const GENRES = [
  'Business & Entrepreneurship', 'Arts, Media & Design', 'Engineering & Technology', 'Health & Medicine', 'Science',
  'Human Sciences & Psychology', 'Education & Learning', 'Environment & Sustainability', 'Society & Culture',
  'Politics & Global Issues', 'Personal Growth & Wellbeing', 'Sports & Adventure', 'Other',
];
export const STATUS_LABEL: Record<SpeakerStatus, string> = { new: 'New', shortlisted: 'Shortlisted', interview: 'Interview', coaching: 'Coaching', confirmed: 'Confirmed', spoke: 'Spoke', declined: 'Declined' };
export const isOpen = (c: SpeakerCall, now = Date.now()) => c.is_public && Date.parse(c.opens_at) <= now && Date.parse(c.closes_at) >= now;

type Table = 'talk_speakers' | 'speaker_calls' | 'talk_events' | 'talk_contacts';
export interface TalksApi {
  list<T>(table: Table): Promise<T[]>;
  save<T extends { id?: string }>(table: Table, row: Partial<T> & { id?: string }): Promise<void>;
  remove(table: Table, id: string): Promise<void>;
  publish(speakerId: string, eventId: string): Promise<void>;
  /** Public: the call for speakers that's open right now, if any. */
  openCall(): Promise<SpeakerCall | null>;
  apply(input: SpeakApplication): Promise<void>;
}

async function run<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw toApiError(error);
  return data as T;
}

const live: TalksApi = {
  async list(table) { return run(db().from(table).select('*').order('created_at', { ascending: false })); },
  async save(table, row) {
    const { id, ...f } = row as Record<string, unknown>;
    await run(id ? db().from(table).update(f).eq('id', id) : db().from(table).insert(f));
  },
  async remove(table, id) { await run(db().from(table).delete().eq('id', id)); },
  async publish(speakerId, eventId) { await run(db().rpc('publish_talk_speaker', { p_id: speakerId, p_event_id: eventId })); },
  async openCall() {
    const now = new Date().toISOString();
    const rows = await run<SpeakerCall[]>(db().from('speaker_calls').select('id, title, intro, opens_at, closes_at, is_public, questions, created_at').eq('is_public', true).lte('opens_at', now).gte('closes_at', now).order('closes_at').limit(1));
    return rows[0] ?? null;
  },
  async apply(input) {
    const { error } = await db().functions.invoke('public-forms', { body: { action: 'speak', ...input } });
    if (error) {
      const ctx = (error as { context?: Response }).context;
      const payload = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null;
      if (payload?.error) throw new ApiError(payload.error, payload.message ?? friendly(payload.error));
      throw toApiError(error);
    }
  },
};

// ---------------------------------------------------------------- demo
const KEY = 'tx-demo-talks-v1';
type Store = Record<Table, Record<string, unknown>[]>;
let mem: Store | null = null;
const day = (d: number) => new Date(Date.now() + d * 86400_000).toISOString();
function store(): Store {
  if (mem) return mem;
  try { const raw = localStorage.getItem(KEY); if (raw) return (mem = JSON.parse(raw)); } catch { /* private window */ }
  const call = { id: 'call-1', title: 'Call for speakers · Spring 2027', intro: 'Have an idea worth spreading? Tell us about it.', opens_at: day(-3), closes_at: day(20), is_public: true, questions: [{ id: 'q1', label: 'Have you spoken in public before?', required: false }], created_at: day(-3) };
  return (mem = {
    speaker_calls: [call],
    talk_speakers: [
      { id: 'sp-1', call_id: 'call-1', name: 'Mona Adel', email: 'mona@example.com', phone: '+20 100 000 0001', organization: 'GUC · Architecture', topic: 'Cities that listen', field: 'Arts, Media & Design', links: null, bio: null, photo_url: null, video_url: 'https://drive.google.com/file/d/demo/view', source: 'applied', status: 'new', answers: { idea: 'How cities could be designed around how people actually move.', why: 'I want students to see their campus differently.', tedx: 'Independently organized TED-style events under a TED licence.' }, score: null, notes: null, event_id: null, published_speaker_id: null, created_at: day(-1) },
      { id: 'sp-2', call_id: null, name: 'Dr. Karim Fathy', email: 'karim@example.com', phone: '+20 100 000 0002', organization: 'Cairo University', topic: 'The science of habits', field: 'Human Sciences & Psychology', links: 'linkedin.com/in/demo', bio: null, photo_url: null, video_url: null, source: 'scouted', status: 'shortlisted', answers: {}, score: 4.5, notes: 'Met at TEDxCairo.', event_id: null, published_speaker_id: null, created_at: day(-6) },
    ],
    talk_events: [{ id: 'te-1', name: 'TEDxCairo', kind: 'event', starts_on: day(30).slice(0, 10), place: 'Cairo', link: null, contact_name: 'Nadia', contact_phone: null, contact_email: 'nadia@example.com', status: 'contacted', notes: 'Scouting speakers.', created_at: day(-5) }],
    talk_contacts: [{ id: 'tc-1', name: 'Sara Hamdy', role: 'Speaker coach', organization: 'Freelance', phone: '+20 100 000 0003', email: 'sara@example.com', notes: null, last_contacted: day(-10).slice(0, 10), created_at: day(-12) }],
  });
}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* ignore */ } };

const demo: TalksApi = {
  async list<T>(table: Table) { return store()[table] as T[]; },
  async save(table, row) {
    const s = store();
    if (row.id) Object.assign(s[table].find((r) => r.id === row.id)!, row);
    else s[table].unshift({ created_at: new Date().toISOString(), answers: {}, questions: [], ...row, id: `${table}-${Math.random().toString(36).slice(2, 8)}` });
    persist();
  },
  async remove(table, id) { const s = store(); s[table] = s[table].filter((r) => r.id !== id); persist(); },
  async publish(speakerId, eventId) { const r = store().talk_speakers.find((x) => x.id === speakerId); if (r) { r.published_speaker_id = 'pub-' + speakerId; r.event_id = eventId; } persist(); },
  async openCall() { return (store().speaker_calls as SpeakerCall[]).find((c) => isOpen(c)) ?? null; },
  async apply(input) {
    const s = store();
    if (s.talk_speakers.some((r) => r.call_id === input.call_id && r.email === input.email.toLowerCase())) throw new ApiError('already_applied_to_speak', friendly('already_applied_to_speak'));
    if (!/^https:\/\/(drive|docs)\.google\.com\//i.test(input.video_url)) throw new ApiError('invalid_video_link', friendly('invalid_video_link'));
    s.talk_speakers.unshift({ id: 'sp-' + Math.random().toString(36).slice(2, 8), call_id: input.call_id, name: input.name, email: input.email.toLowerCase(), phone: input.phone, organization: input.organization, topic: input.topic, field: null, links: null, bio: null, photo_url: null, video_url: input.video_url, source: 'applied', status: 'new', answers: input.answers, score: null, notes: null, event_id: null, published_speaker_id: null, created_at: new Date().toISOString() });
    persist();
  },
};

export const talksApi: TalksApi = DEMO ? demo : live;
