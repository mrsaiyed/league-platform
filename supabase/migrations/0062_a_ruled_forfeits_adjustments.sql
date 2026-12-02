-- 0062: the two standings adjustments of a ruled forfeit know their game (S-300, fix round 1
-- of lane 2.286, H1 and M1 of its review).
--
-- A game the old site scored and then ruled a forfeit comes across as played; its result
-- is set to the ruling by two standings adjustments, a pair (0024). Until now they were
-- found again only by their reason text. They now name the game in a column of their own,
-- `ruled_forfeit_game_id`, the fixed kind: set by a source transfer only
-- (`standings.keep_ruled_forfeit_adjustments`, a caller-only command), never by a person's
-- form. A re-run finds them by it, so one the owner changed or binned is never added again,
-- and reopening the game bins the two in the reopening's own transaction.
--
-- Not `game_id`: that column means the game is overturned (S-85), which a reopening
-- refuses; a ruled forfeit is undone by reopening the game. The game is of the same league
-- (the same composite key as 0024's), so 0020's league fence holds. Fixed once written.

alter table public.standings_adjustments add column if not exists ruled_forfeit_game_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'standings_adjustments_ruled_forfeit_game'
  ) then
    alter table public.standings_adjustments add constraint standings_adjustments_ruled_forfeit_game
      foreign key (league_id, ruled_forfeit_game_id) references public.games (league_id, id);
  end if;
end
$$;

create index if not exists standings_adjustments_ruled_forfeit_game
  on public.standings_adjustments (ruled_forfeit_game_id)
  where ruled_forfeit_game_id is not null;

comment on column public.standings_adjustments.ruled_forfeit_game_id is
  'The game whose ruled forfeit this adjustment sets (S-300): set by a source transfer only; reopening the game bins it.';

-- 0024's update trigger, with the new column among those fixed once written.
drop trigger if exists standings_adjustments_on_update on public.standings_adjustments;

create trigger standings_adjustments_on_update before update on public.standings_adjustments
  for each row execute function public.on_row_update(
    'season_id', 'team_id', 'account_id', 'paired_with', 'games_played', 'game_id',
    'ruled_forfeit_game_id'
  );
