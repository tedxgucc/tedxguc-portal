-- Outgoing email queue. Resend accepts 10 requests a second for the whole
-- account, so every email is stored here first and handed out at most 8 a
-- second, however many server functions are running. When the daily or monthly
-- allowance runs out the queue pauses and carries on later: nothing is lost.

create table public.email_queue (
  id uuid primary key default gen_random_uuid(),
  payload jsonb,                       -- the Resend request; cleared once sent (it can hold private links)
  priority int not null default 1,     -- 0 = codes, 1 = normal, 5 = bulk
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'expired')),
  attempts int not null default 0,
  send_after timestamptz not null default now(),
  expires_at timestamptz,
  claimed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index email_queue_due on public.email_queue (priority, created_at) where status in ('pending', 'sending');
create index email_queue_finished on public.email_queue (finished_at) where finished_at is not null;

create table public.email_queue_state (
  only_row boolean primary key default true check (only_row),
  next_claim_at timestamptz not null default now(),
  paused_until timestamptz
);
insert into public.email_queue_state default values;

-- Server functions only: no policies, no grants to members or guests.
alter table public.email_queue enable row level security;
alter table public.email_queue_state enable row level security;
revoke all on public.email_queue, public.email_queue_state from public, anon, authenticated;
grant select, insert, update, delete on public.email_queue, public.email_queue_state to service_role;

-- The next batch to send. The single state row is locked, so at most 8 emails
-- are handed out each second across every running function.
-- busy = someone else took this second; waiting = more emails are due.
create function public.claim_emails() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_state public.email_queue_state;
  v_now timestamptz;
  v_emails jsonb;
  v_waiting boolean;
begin
  select * into v_state from public.email_queue_state for update;
  v_now := clock_timestamp();
  if v_state.paused_until > v_now then
    return jsonb_build_object('emails', '[]'::jsonb, 'busy', false, 'waiting', false);
  end if;
  if v_state.next_claim_at > v_now then
    return jsonb_build_object('emails', '[]'::jsonb, 'busy', true, 'waiting', true);
  end if;

  update public.email_queue set status = 'expired', payload = null, finished_at = v_now
   where status in ('pending', 'sending') and expires_at < v_now;

  -- 'sending' for over 5 minutes means the function stopped midway. Resend
  -- ignores a repeat of the same id, so trying again cannot send it twice.
  with due as (
    select id from public.email_queue
     where (status = 'pending' and send_after <= v_now)
        or (status = 'sending' and claimed_at < v_now - interval '5 minutes')
     order by priority, created_at limit 8
  ), claimed as (
    update public.email_queue q set status = 'sending', claimed_at = v_now, attempts = q.attempts + 1
      from due where q.id = due.id
    returning q.id, q.payload
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'payload', payload)), '[]'::jsonb) into v_emails from claimed;

  if jsonb_array_length(v_emails) > 0 then
    update public.email_queue_state set next_claim_at = v_now + interval '1 second', paused_until = null where only_row;
  end if;
  select exists (select 1 from public.email_queue where status = 'pending' and send_after <= v_now + interval '10 seconds') into v_waiting;
  return jsonb_build_object('emails', v_emails, 'busy', false, 'waiting', v_waiting);
end $$;

-- What happened to one email: sent | retry | daily_quota | monthly_quota | failed
create function public.finish_email(p_id uuid, p_outcome text, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome = 'sent' then
    update public.email_queue set status = 'sent', payload = null, last_error = null, finished_at = now() where id = p_id;
  elsif p_outcome in ('daily_quota', 'monthly_quota') then
    -- Not this email's fault: keep it, and stop until the allowance is back (00:00 UTC for the daily one).
    update public.email_queue set status = 'pending', attempts = greatest(attempts - 1, 0), last_error = p_error where id = p_id;
    update public.email_queue_state set paused_until = case when p_outcome = 'daily_quota'
      then (date_trunc('day', now() at time zone 'UTC') + interval '1 day 1 minute') at time zone 'UTC'
      else now() + interval '1 hour' end where only_row;
  elsif p_outcome = 'retry' then
    update public.email_queue set
      status = case when attempts >= 8 then 'failed' else 'pending' end,
      finished_at = case when attempts >= 8 then now() end,
      send_after = now() + least(power(2, attempts), 300) * interval '1 second',
      last_error = p_error
     where id = p_id;
  elsif p_outcome = 'failed' then
    update public.email_queue set status = 'failed', last_error = p_error, finished_at = now() where id = p_id;
  else
    raise exception 'invalid_outcome';
  end if;
end $$;

revoke execute on function public.claim_emails(), public.finish_email(uuid, text, text) from public, anon, authenticated;
grant execute on function public.claim_emails(), public.finish_email(uuid, text, text) to service_role;

-- Every minute: wake the email-worker if anything is waiting. The worker takes
-- no input and only sends what is already due, so it needs no secret.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    perform cron.schedule('send-queued-emails', '* * * * *', $job$
      select net.http_post(url := 'https://qqgnvrjqrxafskkwxsvc.supabase.co/functions/v1/email-worker', body := '{}'::jsonb)
       where exists (select 1 from public.email_queue where (status = 'pending' and send_after <= now()) or (status = 'sending' and claimed_at < now() - interval '5 minutes'))
         and not exists (select 1 from public.email_queue_state where paused_until > now())
    $job$);
    perform cron.schedule('clean-email-queue', '37 3 * * *', $job$ delete from public.email_queue where finished_at < now() - interval '7 days' $job$);
  end if;
end $$;
