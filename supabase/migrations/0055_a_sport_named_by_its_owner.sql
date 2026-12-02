-- 0055: the name an owner types for "Another sport" (step 2.290, S-285, T-924).
--
-- The sports are a data list in packages/contracts (`sports.ts`); a program keeps the
-- key of its sport in `sport_key` (0003). "Another sport" has no name of ours, so the
-- name the owner typed is kept beside the key. It is null for every sport of the list,
-- and only "Another sport" ('other') has one. Not personal: a sport's name, like the
-- program's own name. A league made before this step keeps null (basketball).

alter table public.programs
  add column sport_name text;

alter table public.programs
  add constraint programs_sport_name_length check (
    sport_name is null or length(btrim(sport_name)) between 1 and 60
  ),
  add constraint programs_sport_name_only_other check (
    (sport_name is not null) = (sport_key = 'other')
  );
