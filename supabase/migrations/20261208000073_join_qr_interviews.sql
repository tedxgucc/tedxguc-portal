-- 0073 · QR-only joining and interview slots for one or two applicants.
-- A slot that takes two applicants is stored as two rows at the same time
-- for the same team, so every existing screen keeps working per applicant.

-- The same interviewer may hold identical time slots for the same team
-- (that is how a 2-applicant slot is stored); other overlaps still clash.
create or replace function private.check_interview_slot_conflict() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.users where id = any(new.interviewer_ids) order by id for update;
  if exists(select 1 from public.interview_slots s
    where s.id <> new.id and s.interviewer_ids && new.interviewer_ids
      and s.starts_at < new.ends_at and s.ends_at > new.starts_at
      and not (s.team_id = new.team_id and s.starts_at = new.starts_at and s.ends_at = new.ends_at)) then
    raise exception 'interview_time_conflict';
  end if;
  return new;
end $$;

-- Each published slot may say how many applicants it takes (1 or 2).
create or replace function public.save_interview_availability(p_cycle_id uuid, p_team_id uuid, p_schedule jsonb, p_slots jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_slot record; v_added int := 0; v_skipped int := 0; v_have int; v_cap int;
begin
  perform 1 from public.users where id = auth.uid() for update;
  perform 1 from public.memberships where user_id = auth.uid() and season_id = private.active_season_id() and status = 'active' for share;
  if not private.can_manage_team(p_team_id) or not exists (
    select 1 from public.recruitment_cycles c join public.teams t on t.season_id = c.season_id
    where c.id = p_cycle_id and t.id = p_team_id and c.season_id = private.active_season_id() and c.kind = 'associates'
  ) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_schedule is null or jsonb_typeof(p_schedule) <> 'object'
    or jsonb_typeof(p_schedule -> 'weekly') is distinct from 'array'
    or jsonb_array_length(p_schedule -> 'weekly') <> 7
    or p_slots is null or jsonb_typeof(p_slots) <> 'array' then raise exception 'invalid_availability'; end if;
  if jsonb_array_length(p_slots) > 500 then raise exception 'too_many_slots'; end if;
  for v_slot in select * from jsonb_to_recordset(p_slots) as x(starts_at timestamptz, ends_at timestamptz, capacity int) loop
    if v_slot.starts_at is null or v_slot.ends_at is null or v_slot.starts_at <= now()
      or v_slot.ends_at <= v_slot.starts_at or v_slot.ends_at - v_slot.starts_at > interval '4 hours' then
      raise exception 'invalid_interview_time';
    end if;
    v_cap := least(greatest(coalesce(v_slot.capacity, 1), 1), 2);
    select count(*) into v_have from public.interview_slots s where s.cycle_id = p_cycle_id and s.team_id = p_team_id
      and s.starts_at = v_slot.starts_at and s.ends_at = v_slot.ends_at and auth.uid() = any(s.interviewer_ids);
    if v_have >= v_cap then v_skipped := v_skipped + 1; continue; end if;
    while v_have < v_cap loop
      insert into public.interview_slots(cycle_id, team_id, starts_at, ends_at, location, interviewer_ids)
        values(p_cycle_id, p_team_id, v_slot.starts_at, v_slot.ends_at, nullif(trim(p_schedule ->> 'location'), ''), array[auth.uid()]);
      v_have := v_have + 1; v_added := v_added + 1;
    end loop;
  end loop;
  insert into public.interview_availability(user_id, cycle_id, team_id, schedule)
    values(auth.uid(), p_cycle_id, p_team_id, p_schedule)
    on conflict(user_id, cycle_id, team_id) do update set schedule = excluded.schedule, updated_at = now();
  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end $$;

-- Applicants see each free time once, even when it holds two seats.
create or replace function public.get_application_by_token(p_status_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'application_id', a.id,
    'applicant_name', a.applicant_name,
    'cycle', c.name,
    'stage', private.public_stage(a.stage, c.rejections_released_at is not null or a.rejection_notified_at is not null),
    'teams', (select jsonb_agg(t.name order by array_position(a.team_choices, t.id))
              from public.teams t where t.id = any (a.team_choices)),
    'interview', (select jsonb_build_object('slot_id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
                                            'location', s.location, 'team', t.name)
                  from public.interview_slots s join public.teams t on t.id = s.team_id
                  where s.application_id = a.id),
    'open_slots', case when a.stage in ('applied', 'screened', 'interview') then coalesce((
        select jsonb_agg(x.j order by x.starts_at) from (
          select distinct on (s.team_id, s.starts_at) s.starts_at,
                 jsonb_build_object('slot_id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
                                    'location', s.location, 'team', t.name) as j
          from public.interview_slots s join public.teams t on t.id = s.team_id
          where s.cycle_id = a.cycle_id and s.team_id = a.team_choices[1]
            and s.application_id is null and s.starts_at > now() + interval '1 hour'
          order by s.team_id, s.starts_at, s.id) x), '[]'::jsonb) end)
  from public.applications a
  join public.recruitment_cycles c on c.id = a.cycle_id
  where a.status_token_hash = private.hash_token(p_status_token)
$$;

-- Booking a time that holds two seats takes whichever seat is still free.
create or replace function public.book_interview_slot(p_status_token text, p_slot_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_app public.applications;
  v_slot public.interview_slots;
begin
  select * into v_app from public.applications
  where status_token_hash = private.hash_token(p_status_token) for update;
  if not found then raise exception 'not_found'; end if;
  if v_app.stage not in ('applied', 'screened', 'interview') then raise exception 'not_invited_to_interview'; end if;

  select * into v_slot from public.interview_slots where id = p_slot_id for update;
  if not found or v_slot.cycle_id <> v_app.cycle_id or not (v_slot.team_id = any (v_app.team_choices)) then
    raise exception 'slot_not_found';
  end if;
  if v_slot.application_id is not null and v_slot.application_id <> v_app.id then
    select * into v_slot from public.interview_slots s
     where s.cycle_id = v_slot.cycle_id and s.team_id = v_slot.team_id and s.starts_at = v_slot.starts_at
       and s.ends_at = v_slot.ends_at and s.application_id is null
     order by s.id limit 1 for update skip locked;
    if not found then raise exception 'slot_taken'; end if;
  end if;
  if v_slot.starts_at <= now() + interval '1 hour' then
    raise exception 'slot_too_soon';
  end if;

  update public.interview_slots set application_id = null, booked_at = null
   where application_id = v_app.id and id <> v_slot.id;
  update public.interview_slots set application_id = v_app.id, booked_at = now() where id = v_slot.id;

  update public.applications set stage = 'interview', stage_changed_at = now() where id = v_app.id and stage <> 'interview';

  perform private.notify(v_slot.interviewer_ids, 'interview_booked',
    'Interview booked: ' || v_app.applicant_name, null, '/portal/recruitment/' || v_app.id);
  return jsonb_build_object('slot_id', v_slot.id, 'starts_at', v_slot.starts_at, 'ends_at', v_slot.ends_at, 'location', v_slot.location);
end $$;
