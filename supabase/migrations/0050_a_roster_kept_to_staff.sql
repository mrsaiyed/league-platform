-- 0050: whether a team's roster is public (step 2.219, S-259, T-889 to T-892).
--
-- A team's roster is "shown" (every team today, and every team added later unless its
-- admins say otherwise, so nothing changes for a league that does nothing) or "staff"
-- (staff only): the team's own staff and the league's admins see its people as before; a
-- visitor, a member of another team and anyone signed out are sent none of its people,
-- names or shirt numbers, on the team page, in its page data or in a game's box score. The
-- check happens in core's reads (rosterShown, beside S-22's statsShown), not here.
--
-- Guarded as the team's other settings are: a check of the known values, the teams
-- table's own league fence (T-61) and its version and updated_at trigger (0008). Adding a
-- column with a constant default rewrites no row and saves nothing for a league: every
-- existing team reads "shown".

alter table public.teams
  add column roster_visibility text not null default 'shown',
  add constraint teams_roster_visibility check (roster_visibility in ('shown', 'staff'));

comment on column public.teams.roster_visibility is
  'Whether the team''s people are public (S-259): shown, or staff for its own staff and the league''s admins only.';
