-- 0072 · Every Curator sees all orientation sign-ups (all divisions), not
-- only the ones interested in their own teams. Executives still see their teams'.
create policy "Curators see all interested students" on public.orientation_signups for select to authenticated
  using ((select private.my_role()) = 'curator');
