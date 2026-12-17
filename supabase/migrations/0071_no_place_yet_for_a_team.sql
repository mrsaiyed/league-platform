-- 0071: "No place yet" for a team in a school (step 2.364; P7 §2.1; S-404, S-415, S-450).
--
-- A team's place falls back to its school's (0070). An admin who chose "No place yet" for
-- a team in a school is kept to that choice by this mark: the team then has no place, is
-- left out of every mile figure and named as having none, as a team in no school is.
-- Choosing a place again (the school's, a home gym or a ZIP code) clears it. The mark is
-- set only with no home gym and no typed place, which the check below holds.
--
-- Staff only, as every place column (S-405, T-1094): no public read selects it. A league's
-- export carries no place column (step 2.132's teams sheet), so it carries no mark; the
-- erase of a league removes it with the team's row (0070's purge_deleted_league).

alter table public.teams
  add column place_none boolean not null default false;

alter table public.teams
  add constraint teams_place_none_alone check (
    not place_none or (home_venue_id is null and place_text is null)
  );

comment on column public.teams.place_none is
  'The admin chose "No place yet" (step 2.364, S-450): the team takes no place from its school. Staff only (S-405).';
