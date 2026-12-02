-- 0070 · Orientation: any email address (GUC mail often doesn't arrive),
-- and the student's major. The GUC ID still shows they're a GUCian.
alter table public.orientation_signups drop constraint if exists orientation_signups_email_check;
alter table public.orientation_signups add constraint orientation_signups_email_check
  check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254);
alter table public.orientation_signups add column major text check (major is null or length(trim(major)) between 2 and 80);

drop function public.sign_up_for_orientation(uuid, text, text, text, uuid[]);
create function public.sign_up_for_orientation(p_day_id uuid, p_name text, p_guc_id text, p_email text, p_team_ids uuid[], p_major text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_day public.orientation_days;
  v_count int;
  v_email text := lower(trim(p_email));
  v_guc text := trim(p_guc_id);
  v_major text := nullif(trim(coalesce(p_major, '')), '');
begin
  select * into v_day from public.orientation_days where id = p_day_id for update;
  if not found then raise exception 'orientation_not_found'; end if;
  if v_day.ends_at < now() then raise exception 'orientation_over'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'invalid_name'; end if;
  if v_guc !~ '^\d{1,3}-\d{3,6}$' then raise exception 'invalid_guc_id'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'invalid_email'; end if;
  if v_major is not null and length(v_major) not between 2 and 80 then raise exception 'invalid_major'; end if;
  if cardinality(p_team_ids) not between 1 and 3
     or (select count(distinct t) from unnest(p_team_ids) t) <> cardinality(p_team_ids)
     or exists (select 1 from unnest(p_team_ids) t where not exists (select 1 from public.teams x where x.id = t)) then
    raise exception 'invalid_orientation_teams';
  end if;
  if exists (select 1 from public.orientation_signups where cycle_id = v_day.cycle_id and (guc_id = v_guc or email = v_email)) then
    raise exception 'already_signed_up';
  end if;
  select count(*) into v_count from public.orientation_signups where day_id = p_day_id;
  if v_day.capacity is not null and v_count >= v_day.capacity then
    raise exception 'orientation_full';
  end if;
  insert into public.orientation_signups (cycle_id, day_id, name, guc_id, email, team_ids, major)
  values (v_day.cycle_id, p_day_id, trim(p_name), v_guc, v_email, p_team_ids, v_major);
  return jsonb_build_object('starts_at', v_day.starts_at, 'ends_at', v_day.ends_at, 'location', v_day.location);
end $$;
revoke execute on function public.sign_up_for_orientation(uuid, text, text, text, uuid[], text) from public, anon, authenticated;
grant execute on function public.sign_up_for_orientation(uuid, text, text, text, uuid[], text) to service_role;
