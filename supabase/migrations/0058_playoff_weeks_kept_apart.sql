-- 0058: playoff weeks kept apart (step 2.302; T3 §8, S-4, S-298).
--
-- `public.stages` widens its type: beside a season's one regular stage it may now have
-- one playoff stage. The admin marks a round "Playoffs" and its games move to the
-- playoff stage; standings count the regular stage only. 0009 foresaw this change
-- ("the playoffs migration widens stages_type"); `bracket_slots` waits for the
-- bracket (step 2.304).
--
-- Nothing else changes: a game names its stage as before (0009's `games_stage`), a
-- stage keeps its type (0009's `stages_on_update`), and moving a decided game to
-- another stage needs a correction in the same transaction (0009's
-- `games_result_change_needs_correction`, S-7).
--
-- Made once: the check is replaced by a wider one and the index is new. Nothing is
-- renamed (T-183).

alter table public.stages drop constraint stages_type;
alter table public.stages add constraint stages_type check (type in ('regular', 'playoff'));

create unique index stages_one_playoff
  on public.stages (league_id, season_id) where type = 'playoff';

comment on table public.stages is
  'A part of a season (T3 §8): its regular season and, when a round is marked playoffs, its playoff stage; at most one of each per season. Standings count the regular stage only (S-298).';
