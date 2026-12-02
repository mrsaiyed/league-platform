-- Step 2.287 (S-300, T-940): a game the old site scored and then ruled a forfeit may come
-- across as played, its box score and old score counting, when the owner chooses the old
-- site's way (the default). Its result is then set to the ruling by a standings adjustment,
-- and the game keeps which team the league ruled against, so its page can say "Ruled a
-- forfeit by the league; the numbers count as played". Set by a source transfer only
-- (keepRuledForfeit, a caller-only command); any change of the game's result clears it, as
-- it clears a forfeit's old score (0044). Only on a final game, against one of its teams.
alter table public.games add column if not exists ruled_forfeit_team_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'games_ruled_forfeit_team_of_game'
  ) then
    alter table public.games add constraint games_ruled_forfeit_team_of_game check (
      ruled_forfeit_team_id is null
      or (status = 'final' and ruled_forfeit_team_id in (home_team_id, away_team_id))
    );
  end if;
end
$$;

comment on column public.games.ruled_forfeit_team_id is
  'The team the old site ruled this played game a forfeit against (S-300): its numbers count as played, the result set by a standings adjustment. Set by a source transfer only; cleared with any change of the result.';
