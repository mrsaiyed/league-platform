-- 0044 (to be 0045 at landing, after step 2.231's 0044): a game whose day the old site never recorded (step 2.259 part 1, S-216; F-3).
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
