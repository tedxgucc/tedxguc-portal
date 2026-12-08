-- 0075 · Delete an application from the pipeline (Chairman, or the Curator
-- who decides on it). Its interview time is freed; scores and referrals go
-- with it. Accepted applicants stay (they are members now). Returns the CV
-- path so the server can delete the file too.
create or replace function public.delete_application(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_app public.applications;
begin
  select * into v_app from public.applications where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if not (private.is_chairman() or private.can_decide_application(v_app.team_choices)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_app.stage = 'accepted' then raise exception 'already_accepted'; end if;
  update public.interview_slots set application_id = null, booked_at = null where application_id = p_id;
  delete from public.applications where id = p_id;
  return v_app.cv_path;
end $$;
revoke execute on function public.delete_application(uuid) from public, anon;
grant execute on function public.delete_application(uuid) to authenticated;
