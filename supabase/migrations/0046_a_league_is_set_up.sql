-- 0046 (to be 0047 at landing, after the 0046 another lane holds): a league's set-up, its kind and the teams it plans for (step 2.269, S-227, S-228, T-852).
--
-- The first time an owner opens a league that has not been set up, the admin home offers a
-- short set-up (S-227). `set_up_at` is when it was finished or skipped; null means it is
-- still offered. Every league that exists before this migration counts as set up: the
-- column is added with now() as its default, which fills the rows already there without
-- touching them (no update runs, so no version moves), and the default is then taken away
-- so a league made afterwards starts not set up.
--
-- `league_type` is the kind of league the admin last chose (S-228, T-814): it only says
-- which preset was applied, and no code branches on it. Null: never chosen.
-- `planned_team_count` is "about how many teams", kept for "Generate schedule" (2.74).
--
-- Safe to run twice: each column is added only if missing. Nothing is dropped or renamed
-- (T-183).

alter table public.leagues add column if not exists set_up_at timestamptz default now();
alter table public.leagues alter column set_up_at set default null;

alter table public.leagues add column if not exists league_type text
  check (league_type in ('recreational', 'school', 'youth', 'own'));

alter table public.leagues add column if not exists planned_team_count smallint
  check (planned_team_count between 2 and 400);

comment on column public.leagues.set_up_at is
  'When the owner finished or skipped the set-up (S-227); null while it is still offered.';
comment on column public.leagues.league_type is
  'The kind of league whose preset the admin last applied (S-228); only data, never branched on.';
comment on column public.leagues.planned_team_count is
  'About how many teams the league plans for, from the set-up (S-227); kept for Generate schedule.';
