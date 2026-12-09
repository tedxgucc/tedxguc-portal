-- 0079 · Cash outs with a fatora are claimed back from the university.
-- Finance ticks each one when the university pays it back; anything with
-- a fatora and no tick counts as money not received yet.
alter table public.transactions
  add column uni_received_at timestamptz,
  add column uni_received_by uuid references public.users (id) on delete set null;

create or replace function public.set_uni_received(p_txn_id uuid, p_received boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_finance_admin() or private.is_chairman()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.transactions
     set uni_received_at = case when p_received then now() end,
         uni_received_by = case when p_received then auth.uid() end
   where id = p_txn_id and kind = 'cash_out' and fatora_path is not null and status <> 'void';
  if not found then raise exception 'not_found'; end if;
end $$;
revoke execute on function public.set_uni_received(uuid, boolean) from public, anon;
grant execute on function public.set_uni_received(uuid, boolean) to authenticated;
