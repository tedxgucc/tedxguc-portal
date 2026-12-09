-- 0077 · Interview sheets. Each team keeps its own list of interview
-- questions per round (uploaded from Excel or typed). Each interviewer
-- saves answers and a 1-5 rating per question, an overall score, a verdict
-- (accept / maybe / reject) and the reason behind it.

create table public.interview_question_sets (
  cycle_id   uuid not null references public.recruitment_cycles (id) on delete cascade,
  team_id    uuid not null references public.teams (id) on delete cascade,
  questions  jsonb not null default '[]'
             check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 100),
  updated_by uuid default auth.uid() references public.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (cycle_id, team_id)
);
create trigger interview_question_sets_touch before update on public.interview_question_sets
  for each row execute function private.touch_updated_at();
alter table public.interview_question_sets enable row level security;
create policy "Team leads read interview questions" on public.interview_question_sets for select to authenticated
  using ((select private.can_manage_team(team_id)));
create policy "Team leads add interview questions" on public.interview_question_sets for insert to authenticated
  with check ((select private.can_manage_team(team_id)));
create policy "Team leads edit interview questions" on public.interview_question_sets for update to authenticated
  using ((select private.can_manage_team(team_id))) with check ((select private.can_manage_team(team_id)));
grant select, insert, update on public.interview_question_sets to authenticated;

alter table public.interview_scores
  add column answers jsonb not null default '[]'
    check (jsonb_typeof(answers) = 'array' and jsonb_array_length(answers) <= 100),
  add column verdict text check (verdict in ('accept', 'maybe', 'reject')),
  add column reason  text check (char_length(reason) <= 4000);
grant update (score, notes, answers, verdict, reason) on public.interview_scores to authenticated;
