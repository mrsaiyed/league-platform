-- 0043: a tracked game whose other side is kept as a team, not as people (step 2.233
-- part 1, T-770; S-202, F-12 as changed).
--
-- The Al-Hadi transfer brings the other side's plays in as that team's plays for the
-- game: each of its players is a stand-in id (made from the game, the side and the order
-- the player first plays in), never a person, a name or a number. The engine's state
-- keeps the plays, so the side's totals are the engine's, read from the state as a
-- team's own turnovers are (step 2.196); no box score line is written for a stand-in.
--
-- 1. `game_states.side_as_team`: which side of the game is kept so, 'home' or 'away',
--    or empty for a game whose two sides are people (every game the tracker scores
--    here). The tracker's door sets it from the transfer's batch and never clears it:
--    every later reopening and correction of the game reads it, so none tries to write
--    a line for a stand-in.
--
-- 2. The mark is set once: a trigger refuses any update that changes or clears a mark
--    already set, whoever sends it (the door refuses such a batch first, in plain words;
--    the save keeps a set mark). A mark set later on an unmarked row is the door's to
--    refuse (it reads the game's plays), not this trigger's.
--
-- Safe to run twice: the column is added only if missing, its check and trigger are
-- replaced. Nothing is dropped or renamed (T-183).

alter table public.game_states add column if not exists side_as_team text;

alter table public.game_states drop constraint if exists game_states_side_as_team_side;
alter table public.game_states add constraint game_states_side_as_team_side
  check (side_as_team is null or side_as_team in ('home', 'away'));

comment on column public.game_states.side_as_team is
  'The side of the game kept as a team, not as people (T-770): its plays name stand-ins, and no box score line is written for one. Empty when both sides are people.';

create or replace function public.side_as_team_set_once()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.side_as_team is not null
    and new.side_as_team is distinct from old.side_as_team
  then
    raise exception 'a game''s side kept as a team is set once and never changed or cleared'
      using errcode = 'check_violation', constraint = 'game_states_side_as_team_set_once';
  end if;
  return new;
end;
$$;

comment on function public.side_as_team_set_once() is
  'Refuses changing or clearing a game''s side kept as a team once set (T-770).';

drop trigger if exists game_states_side_as_team_set_once on public.game_states;
create trigger game_states_side_as_team_set_once
  before update of side_as_team on public.game_states
  for each row execute function public.side_as_team_set_once();
