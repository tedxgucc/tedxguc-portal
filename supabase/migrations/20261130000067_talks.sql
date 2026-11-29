-- =====================================================================
-- 0067 · Talks workspace (Chairman, Talks Curator, Talks Executives).
--   speaker_calls     calls for speakers, shown on the site when public
--   talk_speakers     private speaker database (applied, referred, scouted)
--   talk_events       other events, conferences and venues
--   talk_contacts     people the Talks team works with
-- Applications come in through the public-forms server function.
-- =====================================================================

create table public.speaker_calls (
  id          uuid primary key default gen_random_uuid(),
  season_id   uuid not null references public.seasons (id) default private.active_season_id(),
  title       text not null check (length(trim(title)) > 0),
  intro       text,
  opens_at    timestamptz not null default now(),
  closes_at   timestamptz not null,
  is_public   boolean not null default false,
  -- Extra questions on top of the standard ones: [{"id":"q1","label":"…","required":true}]
  questions   jsonb not null default '[]' check (jsonb_typeof(questions) = 'array'),
  created_by  uuid references public.users (id) default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (closes_at > opens_at)
);
create trigger speaker_calls_touch before update on public.speaker_calls
  for each row execute function private.touch_updated_at();

create table public.talk_speakers (
  id                   uuid primary key default gen_random_uuid(),
  season_id            uuid not null references public.seasons (id) default private.active_season_id(),
  call_id              uuid references public.speaker_calls (id) on delete set null,
  name                 text not null check (length(trim(name)) > 0),
  email                text check (email is null or email = lower(email)),
  phone                text,
  organization         text,
  topic                text,
  field                text,
  links                text,
  bio                  text,
  photo_url            text,
  video_url            text,
  source               text not null default 'scouted' check (source in ('applied', 'referred', 'scouted')),
  status               text not null default 'new' check (status in ('new', 'shortlisted', 'interview', 'coaching', 'confirmed', 'spoke', 'declined')),
  -- Standard answers: idea, why, tedx; plus any extra call questions by id.
  answers              jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  score                numeric(3, 1) check (score between 0 and 5),
  notes                text,
  event_id             uuid references public.events (id) on delete set null,
  published_speaker_id uuid references public.speakers (id) on delete set null,
  created_by           uuid references public.users (id) default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index talk_speakers_one_per_call on public.talk_speakers (call_id, email) where call_id is not null and email is not null;
create index talk_speakers_status_idx on public.talk_speakers (status, created_at desc);
create trigger talk_speakers_touch before update on public.talk_speakers
  for each row execute function private.touch_updated_at();

create table public.talk_events (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(trim(name)) > 0),
  kind          text not null default 'event' check (kind in ('event', 'conference', 'venue', 'other')),
  starts_on     date,
  place         text,
  link          text,
  contact_name  text,
  contact_phone text,
  contact_email text,
  status        text not null default 'idea' check (status in ('idea', 'contacted', 'confirmed', 'done', 'declined')),
  notes         text,
  created_by    uuid references public.users (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger talk_events_touch before update on public.talk_events
  for each row execute function private.touch_updated_at();

create table public.talk_contacts (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (length(trim(name)) > 0),
  role            text,
  organization    text,
  phone           text,
  email           text,
  notes           text,
  last_contacted  date,
  created_by      uuid references public.users (id) default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger talk_contacts_touch before update on public.talk_contacts
  for each row execute function private.touch_updated_at();

-- Access: the Talks workspace (Chairman, Talks Curator, Talks Executives).
alter table public.speaker_calls enable row level security;
alter table public.talk_speakers enable row level security;
alter table public.talk_events enable row level security;
alter table public.talk_contacts enable row level security;

create policy "Talks team manages calls" on public.speaker_calls for all to authenticated
  using ((select private.can_manage_speakers())) with check ((select private.can_manage_speakers()));
create policy "Anyone reads public calls" on public.speaker_calls for select to anon, authenticated
  using (is_public);
create policy "Talks team manages speakers" on public.talk_speakers for all to authenticated
  using ((select private.can_manage_speakers())) with check ((select private.can_manage_speakers()));
create policy "Talks team manages talk events" on public.talk_events for all to authenticated
  using ((select private.can_manage_speakers())) with check ((select private.can_manage_speakers()));
create policy "Talks team manages talk contacts" on public.talk_contacts for all to authenticated
  using ((select private.can_manage_speakers())) with check ((select private.can_manage_speakers()));

grant select on public.speaker_calls to anon;
grant select, insert, update, delete on public.speaker_calls, public.talk_speakers, public.talk_events, public.talk_contacts to authenticated;
revoke all on public.talk_speakers, public.talk_events, public.talk_contacts from anon;

-- Public application (called by the public-forms server function only).
create function public.apply_to_speak(
  p_call_id uuid, p_name text, p_email text, p_phone text, p_organization text,
  p_topic text, p_answers jsonb, p_video_url text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_call public.speaker_calls;
  v_email text := lower(trim(p_email));
  v_id uuid;
  v_q jsonb;
  v_team uuid[];
begin
  select * into v_call from public.speaker_calls where id = p_call_id;
  if not found or not v_call.is_public or now() < v_call.opens_at or now() > v_call.closes_at then
    raise exception 'call_not_open';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'invalid_name'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if length(trim(coalesce(p_topic, ''))) = 0
     or length(trim(coalesce(p_answers ->> 'why', ''))) = 0
     or length(trim(coalesce(p_answers ->> 'tedx', ''))) = 0 then
    raise exception 'missing_answers';
  end if;
  if coalesce(p_video_url, '') !~* '^https://(drive|docs)\.google\.com/' then raise exception 'invalid_video_link'; end if;
  for v_q in select * from jsonb_array_elements(v_call.questions) loop
    if coalesce((v_q ->> 'required')::boolean, false) and length(trim(coalesce(p_answers ->> (v_q ->> 'id'), ''))) = 0 then
      raise exception 'missing_answers';
    end if;
  end loop;
  if exists (select 1 from public.talk_speakers where call_id = p_call_id and email = v_email) then
    raise exception 'already_applied_to_speak';
  end if;
  insert into public.talk_speakers (season_id, call_id, name, email, phone, organization, topic, answers, video_url, source, status, created_by)
  values (v_call.season_id, p_call_id, trim(p_name), v_email, nullif(trim(coalesce(p_phone, '')), ''), nullif(trim(coalesce(p_organization, '')), ''),
          trim(p_topic), p_answers, trim(p_video_url), 'applied', 'new', null)
  returning id into v_id;

  select array_agg(distinct m.user_id) into v_team
  from public.memberships m
  join public.seasons s on s.id = m.season_id and s.is_active
  where m.status = 'active' and private.can_manage_speakers(m.user_id);
  if v_team is not null then
    perform private.notify(v_team, 'speaker_applied', 'New speaker application: ' || trim(p_name), trim(p_topic), '/portal/talks');
  end if;
  return jsonb_build_object('id', v_id, 'call_title', v_call.title);
end $$;
revoke execute on function public.apply_to_speak(uuid, text, text, text, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.apply_to_speak(uuid, text, text, text, text, text, jsonb, text) to service_role;

-- Publish a confirmed speaker to the public site (as a speaker card on an event).
create function public.publish_talk_speaker(p_id uuid, p_event_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.talk_speakers;
  v_sid uuid;
begin
  if not private.can_manage_speakers() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into v from public.talk_speakers where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if v.published_speaker_id is not null then
    update public.speakers set name = v.name, bio = v.bio, photo_url = v.photo_url, talk_title = v.topic, event_id = p_event_id, is_public = true
     where id = v.published_speaker_id returning id into v_sid;
  end if;
  if v_sid is null then
    insert into public.speakers (event_id, name, bio, photo_url, talk_title, is_public)
    values (p_event_id, v.name, v.bio, v.photo_url, v.topic, true) returning id into v_sid;
  end if;
  update public.talk_speakers set published_speaker_id = v_sid, event_id = p_event_id where id = p_id;
  return v_sid;
end $$;
revoke execute on function public.publish_talk_speaker(uuid, uuid) from public, anon;
grant execute on function public.publish_talk_speaker(uuid, uuid) to authenticated;
