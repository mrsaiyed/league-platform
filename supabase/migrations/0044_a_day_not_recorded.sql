-- 0044 (to be 0045 at landing, after step 2.231's 0044): a game whose day the old site never recorded, and a forfeit's old score (step 2.259, S-216, S-218; F-3).
--
-- A source transfer brings a played, scored game that carries no day: its day is taken
-- from the same week's other games, else the week before's day plus seven days, else the
-- season's last day, and the game is marked here so its page says in plain words that
-- the day was not recorded. The mark is set by the transfer only (a history command,
-- T-807); any later change of the game's day or time by the admin clears it (the day is
-- then the admin's).
--
-- Safe to run twice: the column is added only if missing. Nothing is dropped or renamed
-- (T-183).

alter table public.games add column if not exists day_not_recorded boolean not null default false;

comment on column public.games.day_not_recorded is
  'True when the transfer worked the day out because the old site recorded none (S-216); cleared when the day is changed.';

-- Part 2 (S-218, T-806): a forfeit that the old site had scored and kept lines for (played,
-- then ruled a forfeit). The platform keeps no score or lines for a forfeit, so the game
-- comes over as the forfeit the source says, its lines are not carried, and the old site's
-- score is kept here as two numbers, never as typed text: the game's page says in fixed
-- words that the old site kept this score and that its numbers are not counted. Set by the
-- transfer only (a history command); shown only while the game is a forfeit, and cleared
-- when the game is reopened, so an admin who rules it again never sees the old note.

alter table public.games add column if not exists forfeit_old_home_score integer;
alter table public.games add column if not exists forfeit_old_away_score integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'games_forfeit_old_score_pair'
  ) then
    alter table public.games add constraint games_forfeit_old_score_pair check (
      num_nonnulls(forfeit_old_home_score, forfeit_old_away_score) = 0
      or (num_nonnulls(forfeit_old_home_score, forfeit_old_away_score) = 2
          and forfeit_old_home_score >= 0 and forfeit_old_away_score >= 0)
    );
  end if;
end $$;

comment on column public.games.forfeit_old_home_score is
  'The old site''s home score of a game it ruled a forfeit (S-218): kept, not counted.';
comment on column public.games.forfeit_old_away_score is
  'The old site''s away score of a game it ruled a forfeit (S-218): kept, not counted.';

-- Part 3 (S-219, T-808): a walk-up the transfer brought (S-217) is not a person met at a
-- scorer's table, so S-136's rule (no date and no tick: a child until an admin says) does
-- not apply to them by that alone; their name follows the league's audience as a
-- registered player's does (R-15, R-28). The place keeps its game (added_at_game_id) and
-- is marked here; only the transfer's history addition sets the mark. Nothing loosens
-- S-136 for a walk-up added at the table.

alter table public.roster_entries add column if not exists added_by_transfer boolean not null default false;

comment on column public.roster_entries.added_by_transfer is
  'True for a walk-up place a source transfer made (S-217, S-219): not counted as added at a scorer''s table for S-136.';
