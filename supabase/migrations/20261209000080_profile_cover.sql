-- 0080 · Profile cover photo (shown behind the profile header).
alter table public.users add column cover_url text check (cover_url is null or length(cover_url) <= 500);
grant update (cover_url) on public.users to authenticated;
