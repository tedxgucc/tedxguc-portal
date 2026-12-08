-- 0076 · Teams are open for applying when they have free interview times
-- (the Roles step is gone). Public helper lists those teams for the QR page.
create or replace function public.join_open_teams(p_cycle_id uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct s.team_id), '{}') from public.interview_slots s
  where s.cycle_id = p_cycle_id and s.application_id is null
    and s.starts_at > now() + interval '1 hour'
    and (s.bookable_from is null or s.bookable_from <= now())
$$;
revoke execute on function public.join_open_teams(uuid) from public;
grant execute on function public.join_open_teams(uuid) to anon, authenticated, service_role;

create or replace function public.submit_application(
  p_cycle_id uuid, p_name text, p_email text, p_phone text,
  p_team_choices uuid[], p_answers jsonb default '{}', p_cv_path text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_cycle public.recruitment_cycles;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name  text := trim(coalesce(p_name, ''));
  v_token text := private.new_token();
  v_q     jsonb;
  v_id    uuid;
begin
  select * into v_cycle from public.recruitment_cycles where id = p_cycle_id;
  if not found or v_cycle.kind <> 'associates' or now() not between v_cycle.opens_at and v_cycle.closes_at then
    raise exception 'cycle_not_open';
  end if;
  if v_name = '' or length(v_name) > 120 then raise exception 'invalid_name'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if p_team_choices is null or cardinality(p_team_choices) not between 1 and 2
     or cardinality(p_team_choices) <> (select count(distinct t) from unnest(p_team_choices) t) then
    raise exception 'invalid_team_choices';
  end if;
  -- First choice: a team of this round's season with a free interview time
  -- (or, for older rounds, an open role).
  -- Second preference: any team of the same season.
  if exists (select 1 from unnest(p_team_choices) t
             where not exists (select 1 from public.teams x where x.id = t and x.season_id = v_cycle.season_id))
     or not (p_team_choices[1] = any (public.join_open_teams(p_cycle_id))
             or exists (select 1 from public.positions p where p.cycle_id = p_cycle_id and p.team_id = p_team_choices[1] and p.is_open)) then
    raise exception 'team_not_recruiting';
  end if;
  for v_q in
    select q from public.positions p, jsonb_array_elements(p.questions) q
    where p.cycle_id = p_cycle_id and p.team_id = any (p_team_choices)
      and coalesce((q ->> 'required')::boolean, false)
  loop
    if coalesce(trim(p_answers ->> (v_q ->> 'id')), '') = '' then
      raise exception 'missing_field:%', v_q ->> 'label';
    end if;
  end loop;
  if p_cv_path is not null and p_cv_path !~ ('^cv/' || p_cycle_id::text || '/[0-9a-f-]{36}\.pdf$') then
    raise exception 'invalid_cv';
  end if;
  if exists (select 1 from public.applications
             where cycle_id = p_cycle_id and applicant_email = v_email and stage <> 'withdrawn') then
    raise exception 'already_applied';
  end if;

  insert into public.applications (cycle_id, applicant_name, applicant_email, applicant_phone,
                                   team_choices, answers, cv_path, status_token_hash, consent_at)
  values (p_cycle_id, v_name, v_email, nullif(trim(p_phone), ''), p_team_choices,
          coalesce(p_answers, '{}'), p_cv_path, private.hash_token(v_token), now())
  returning id into v_id;

  -- Tell the Executives of the chosen teams.
  perform private.notify(
    array(select m.user_id from public.memberships m
          where m.team_id = any (p_team_choices) and m.role = 'executive' and m.status = 'active'),
    'new_application', 'New application: ' || v_name, null, '/portal/recruitment/' || v_id);

  return jsonb_build_object('application_id', v_id, 'status_token', v_token,
                            'applicant_name', v_name, 'applicant_email', v_email, 'cycle_name', v_cycle.name);
end $$;
