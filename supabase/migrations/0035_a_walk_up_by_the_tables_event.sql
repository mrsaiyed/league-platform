-- 0035: finding the scorer's table's add-player events of a person (step 2.254, T-524).
--
-- Whether a person was "added at a scorer's table" (S-136) is also read from the
-- table's own add-player event naming them (minor-by-age-sql.ts, addedAtTableOfPerson):
-- game_events of the person's league, of type 'add-player', whose payload's playerId is
-- the person's id. That check runs wherever R-28 is asked (the public roster, the people
-- lists, the Privacy screen), once for each person of no recorded age. Without an index
-- it reads every event of the league; this one finds those events directly. It holds
-- only add-player events, a few per game, so it stays small however many taps a league
-- scores. game_events is only ever added to (T-45), so nothing else changes.

create index game_events_table_add_by_player
  on public.game_events (league_id, (payload ->> 'playerId'))
  where type = 'add-player';

comment on index public.game_events_table_add_by_player is
  'The scorer''s table''s add-player events by league and the playerId they name (T-524): serves the "added at a scorer''s table" check of S-136 (minor-by-age-sql.ts). Partial to type add-player, which the check names as a literal so any plan can use it.';
