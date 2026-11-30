-- Partnerships workspace: a database of companies and sponsor contacts.
--   Chairman, Operations Curator and the Partnerships Executive see and manage everything.
--   Partnerships Associates add companies and see / edit only the ones they added.

create table public.partner_leads (
  id            uuid primary key default gen_random_uuid(),
  company       text not null check (length(trim(company)) between 1 and 160),
  industry      text check (length(industry) <= 80),
  contact_name  text check (length(contact_name) <= 120),
  contact_role  text check (length(contact_role) <= 120),
  phone         text check (length(phone) <= 40),
  email         text check (length(email) <= 200),
  links         text check (length(links) <= 500),
  notes         text check (length(notes) <= 4000),
  created_by    uuid default auth.uid() references public.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index partner_leads_created_by on public.partner_leads (created_by);
create trigger partner_leads_touch before update on public.partner_leads
  for each row execute function private.touch_updated_at();

create function private.leads_partnerships(p_uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.leads_kind('operations', p_uid)
      or exists (select 1 from private.membership_of(p_uid) m where m.role = 'executive' and m.team_kind = 'partnerships')
$$;

create function private.is_partnerships_associate(p_uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.membership_of(p_uid) m where m.role = 'associate' and m.team_kind = 'partnerships')
$$;

alter table public.partner_leads enable row level security;
create policy "Partnerships leads manage all" on public.partner_leads for all to authenticated
  using ((select private.leads_partnerships())) with check ((select private.leads_partnerships()));
create policy "Associates read own" on public.partner_leads for select to authenticated
  using ((select private.is_partnerships_associate()) and created_by = (select auth.uid()));
create policy "Associates add own" on public.partner_leads for insert to authenticated
  with check ((select private.is_partnerships_associate()) and created_by = (select auth.uid()));
create policy "Associates edit own" on public.partner_leads for update to authenticated
  using ((select private.is_partnerships_associate()) and created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

grant select, insert, update, delete on public.partner_leads to authenticated;
revoke all on public.partner_leads from anon;
