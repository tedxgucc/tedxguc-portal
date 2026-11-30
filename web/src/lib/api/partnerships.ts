// Partnerships workspace (migration 0069): companies and sponsor contacts.
// Leads (Chairman, Operations Curator, Partnerships Executive) see everything;
// Partnerships Associates add and see only their own (enforced in the database).
import { DEMO } from '../env';
import { db } from '../supabase';
import { toApiError } from './errors';

export type PartnerLead = {
  id: string; company: string; industry: string | null; contact_name: string | null; contact_role: string | null;
  phone: string | null; email: string | null; links: string | null; notes: string | null; created_by: string | null; created_at: string;
};
export type PartnerLeadInput = Omit<PartnerLead, 'id' | 'created_by' | 'created_at'> & { id?: string };

export const INDUSTRIES = [
  'Restaurants', 'Beverages & Coffee', 'Snacks & Packaged Food', 'Fashion & Apparel', 'Beauty & Personal Care', 'Entertainment & Games', 'Sports & Fitness', 'Printing & Services',
  'Banking & Finance', 'Telecom', 'Technology & Software', 'FMCG & Retail', 'Automotive', 'Real Estate & Construction', 'Health & Pharma',
  'Education', 'Media & Advertising', 'Travel & Hospitality', 'Energy & Industry', 'NGO & Foundations', 'Other',
];

export interface PartnershipsApi {
  list(): Promise<PartnerLead[]>;
  save(row: PartnerLeadInput): Promise<void>;
  remove(id: string): Promise<void>;
}

async function run<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw toApiError(error);
  return data as T;
}

const live: PartnershipsApi = {
  async list() { return run(db().from('partner_leads').select('*').order('created_at', { ascending: false })); },
  async save(row) {
    const { id, ...f } = row;
    await run(id ? db().from('partner_leads').update(f).eq('id', id) : db().from('partner_leads').insert(f));
  },
  async remove(id) { await run(db().from('partner_leads').delete().eq('id', id)); },
};

// ---------------------------------------------------------------- demo
const KEY = 'tx-demo-partners-v1';
let mem: PartnerLead[] | null = null;
function store(): PartnerLead[] {
  if (mem) return mem;
  try { const raw = localStorage.getItem(KEY); if (raw) return (mem = JSON.parse(raw)); } catch { /* private window */ }
  const at = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();
  return (mem = [
    { id: 'pl-1', company: 'Nile Bank', industry: 'Banking & Finance', contact_name: 'Omar Said', contact_role: 'Marketing Manager', phone: '+20 100 000 0010', email: 'omar@example.com', links: null, notes: 'Interested in the main event. Call back in January.', created_by: 'u-chair', created_at: at(3) },
    { id: 'pl-2', company: 'Fresh Juice Co.', industry: 'Beverages & Coffee', contact_name: 'Laila', contact_role: 'Brand lead', phone: null, email: 'laila@example.com', links: 'instagram.com/demo', notes: null, created_by: 'someone-else', created_at: at(6) },
  ]);
}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* ignore */ } };

const demo: PartnershipsApi = {
  async list() { return store().map((r) => ({ ...r })); },
  async save(row) {
    const s = store();
    if (row.id) Object.assign(s.find((r) => r.id === row.id)!, row);
    else s.unshift({ ...row, id: 'pl-' + Math.random().toString(36).slice(2, 8), created_by: 'me', created_at: new Date().toISOString() } as PartnerLead);
    persist();
  },
  async remove(id) { mem = store().filter((r) => r.id !== id); persist(); },
};

export const partnershipsApi: PartnershipsApi = DEMO ? demo : live;
