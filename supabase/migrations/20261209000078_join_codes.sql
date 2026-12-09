-- 0078 · Join links the Chairman can regenerate. Each Associates round may
-- have a secret join code; the QR link carries it. Generating a new code
-- makes the old link and QR stop opening the form. A round with no code yet
-- still opens with its id (the links printed before this change).

create table public.cycle_join_codes (
  cycle_id   uuid primary key references public.recruitment_cycles (id) on delete cascade,
  code       text not null unique,
  created_by uuid default auth.uid() references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.cycle_join_codes enable row level security;
-- No policies: read and written only through the functions below.

create or replace function public.rotate_join_code(p_cycle_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text := encode(extensions.gen_random_bytes(9), 'hex');
begin
  if not private.is_chairman() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.recruitment_cycles where id = p_cycle_id and kind = 'associates') then raise exception 'not_found'; end if;
  insert into public.cycle_join_codes (cycle_id, code) values (p_cycle_id, v_code)
    on conflict (cycle_id) do update set code = excluded.code, created_by = auth.uid(), created_at = now();
  return v_code;
end $$;
revoke execute on function public.rotate_join_code(uuid) from public, anon;
grant execute on function public.rotate_join_code(uuid) to authenticated;

create or replace function public.get_join_code(p_cycle_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select code from public.cycle_join_codes where cycle_id = p_cycle_id and private.is_chairman()
$$;
revoke execute on function public.get_join_code(uuid) from public, anon;
grant execute on function public.get_join_code(uuid) to authenticated;

-- The join page turns the code in the link into the round it opens.
create or replace function public.join_cycle_for_code(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select cycle_id from public.cycle_join_codes where code = p_code),
    (select c.id from public.recruitment_cycles c
      where c.id::text = p_code and not exists (select 1 from public.cycle_join_codes j where j.cycle_id = c.id)))
$$;
grant execute on function public.join_cycle_for_code(text) to anon, authenticated;
