-- 0071 · Security fixes from the December 2026 source audit.

-- 1. Invites become memberships only once the email is confirmed.
--    Before: signing up with someone else's invited email (unconfirmed)
--    already consumed the invite and attached the role to that account.
create or replace function private.accept_invite_for(p_user uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_invite public.invites;
begin
  select * into v_invite from public.invites
  where email = lower(p_email) and accepted_at is null and revoked_at is null and expires_at > now()
  order by created_at desc limit 1;
  if found then
    insert into public.memberships (user_id, season_id, role, division_id, team_id)
    values (p_user, v_invite.season_id, v_invite.role, v_invite.division_id, v_invite.team_id);
    update public.invites set accepted_at = now(), accepted_by = p_user where id = v_invite.id;
  end if;
end $$;
revoke execute on function private.accept_invite_for(uuid, text) from public, anon, authenticated;

create or replace function private.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(new.email);
begin
  insert into public.users (id, name, email)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(v_email, '@', 1)),
    v_email);
  insert into public.user_private (user_id) values (new.id);
  if new.email_confirmed_at is not null then
    perform private.accept_invite_for(new.id, v_email);
  end if;
  return new;
end $$;

create or replace function private.handle_auth_user_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform private.accept_invite_for(new.id, new.email);
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
  for each row execute function private.handle_auth_user_confirmed();

-- Inviting an existing account applies at once only if that account's
-- email is confirmed; otherwise it waits for confirmation like a new one.
create or replace function private.invites_apply_to_existing_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select u.id into v_user from public.users u
    join auth.users a on a.id = u.id and a.email_confirmed_at is not null
    where u.email = new.email;
  if v_user is null then return null; end if;
  insert into public.memberships (user_id, season_id, role, division_id, team_id)
  values (v_user, new.season_id, new.role, new.division_id, new.team_id);
  update public.invites set accepted_at = now(), accepted_by = v_user where id = new.id;
  perform private.notify(array[v_user], 'role_assigned', 'You have a new role in TEDxGUC', null, '/portal');
  return null;
end $$;

-- 2. Cashbook: executives edit only their own entries in the active season
--    (finance admins any active-season entry), and new entries go into the
--    active season without a link to another entry.
drop policy if exists "Edit cashbook entries by kind" on public.transactions;
create policy "Edit cashbook entries by kind" on public.transactions for update to authenticated
  using (private.can_write_txn(kind)
         and (private.is_finance_admin() or created_by = (select auth.uid()))
         and season_id = private.active_season_id())
  with check (private.can_write_txn(kind)
         and (private.is_finance_admin() or created_by = (select auth.uid()))
         and season_id = private.active_season_id());
drop policy if exists "Record cashbook entries by kind" on public.transactions;
create policy "Record cashbook entries by kind" on public.transactions for insert to authenticated
  with check (created_by = (select auth.uid()) and private.can_write_txn(kind)
              and season_id = private.active_season_id() and linked_id is null);

-- 3. The private Talks workspace is for the Chairman, the Talks Curator and
--    Talks Executives only (not every Curator).
create or replace function private.can_use_talks(p_uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.leads_kind('talks', p_uid)
      or exists (select 1 from private.membership_of(p_uid) m
                 where m.division_kind = 'talks' and m.role = 'executive')
$$;
drop policy if exists "Talks team manages calls" on public.speaker_calls;
create policy "Talks team manages calls" on public.speaker_calls for all to authenticated
  using ((select private.can_use_talks())) with check ((select private.can_use_talks()));
drop policy if exists "Talks team manages speakers" on public.talk_speakers;
create policy "Talks team manages speakers" on public.talk_speakers for all to authenticated
  using ((select private.can_use_talks())) with check ((select private.can_use_talks()));
drop policy if exists "Talks team manages talk events" on public.talk_events;
create policy "Talks team manages talk events" on public.talk_events for all to authenticated
  using ((select private.can_use_talks())) with check ((select private.can_use_talks()));
drop policy if exists "Talks team manages talk contacts" on public.talk_contacts;
create policy "Talks team manages talk contacts" on public.talk_contacts for all to authenticated
  using ((select private.can_use_talks())) with check ((select private.can_use_talks()));

-- 4. Deleting a member removes all of their club access (including alumni
--    history read access from earlier seasons) and signs them out.
create or replace function public.delete_member(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.is_chairman() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then raise exception 'cannot_delete_yourself'; end if;
  select m.id into v_id from public.memberships m
    join public.seasons s on s.id = m.season_id and s.is_active
    where m.user_id = p_user_id and m.status = 'active' for update;
  if v_id is null then raise exception 'not_a_member'; end if;
  delete from public.team_memberships where membership_id = v_id;
  delete from public.task_assignees ta using public.tasks t
    where ta.task_id = t.id and ta.user_id = p_user_id and t.status not in ('done', 'declined');
  update public.memberships set status = 'removed'
    where user_id = p_user_id and status in ('active', 'alumni');
  delete from auth.sessions where user_id = p_user_id;
  delete from auth.refresh_tokens where user_id = p_user_id::text;
end $$;

-- 5. xAccess: the PIN guess limit is per partner AND card, and only counts
--    once the card code is real, so strangers can't lock a partner out.
create or replace function public.redeem_xaccess(p_code text, p_partner_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_card public.xaccess_cards;
  v_partner public.xaccess_partners;
begin
  select * into v_card from public.xaccess_cards where code = p_code;
  if not found then return jsonb_build_object('ok', false, 'error', 'card_not_found'); end if;
  if not public.hit_rate_limit('xa-pin:' || p_partner_id::text || ':' || v_card.id::text, 10, 3600) then
    return jsonb_build_object('ok', false, 'error', 'too_many_tries');
  end if;
  select * into v_partner from public.xaccess_partners where id = p_partner_id and is_active;
  if not found or v_partner.pin_hash is null or v_partner.pin_hash <> private.hash_token(coalesce(p_pin, '')) then
    return jsonb_build_object('ok', false, 'error', 'wrong_pin');
  end if;
  if private.xaccess_state(v_card) <> 'valid' then return jsonb_build_object('ok', false, 'error', 'card_not_valid'); end if;
  insert into public.xaccess_redemptions (card_id, partner_id) values (v_card.id, v_partner.id);
  return jsonb_build_object('ok', true, 'partner', v_partner.name, 'first_name', split_part(trim(v_card.holder_name), ' ', 1));
end $$;

-- 6. The public site bucket holds pictures only.
update storage.buckets set file_size_limit = 10485760,
       allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
 where id = 'site';
