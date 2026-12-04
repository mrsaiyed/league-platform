-- 0065: a sponsor carries one small logo (step 2.323; T3 §sponsors, S-328, T-971).
--
-- A sponsor's logo is kept in `public.logos` (0046) as a team's is: a PNG at most 256
-- pixels a side and 64 KB, checked by the server (core's logo-png.ts) and by 0046's checks,
-- never changed in place (T-836), served from the league's own logo address. The new
-- nullable `sponsor_id` names the sponsor it is the logo of; a row is the league's own
-- (both null), a team's (team_id) or a sponsor's (sponsor_id), never two at once
-- (logos_one_owner). One per sponsor, by a partial unique index; the league's own logo is
-- now the one row with neither, so 0046's league index is replaced by one that leaves the
-- sponsors' rows out (its old form would allow one sponsor logo per league in all).
--
-- How a sponsor's logo goes (T-971): removing a sponsor marks it removed and keeps its
-- row (T-935), so the sponsor's remove command deletes its logo in the same transaction;
-- the foreign key cascades for the one place a sponsor row itself is deleted, a deleted
-- league's purge (0063's purge removes sponsors before logos, so it is not replaced).
--
-- The fence, the grants and league_rows are 0046's and stay as they are. Made once: the
-- column, constraints and index are new; one index is dropped for its narrower twin, the
-- same rule under a new name (T-183: nothing renamed in place).

alter table public.logos add column sponsor_id uuid;

alter table public.logos
  add constraint logos_sponsor foreign key (league_id, sponsor_id)
    references public.sponsors (league_id, id) on delete cascade,
  add constraint logos_one_owner check (num_nonnulls(team_id, sponsor_id) <= 1);

create unique index logos_one_per_sponsor on public.logos (league_id, sponsor_id)
  where sponsor_id is not null;

create unique index logos_one_for_the_league on public.logos (league_id)
  where team_id is null and sponsor_id is null;
drop index public.logos_one_per_league;

comment on table public.logos is
  'One small PNG logo for a team (team_id), a sponsor (sponsor_id, since 0065) or the league (neither) (steps 2.274 and 2.323, S-241, S-328): at most 256 pixels a side and 64 KB, never changed in place (T-836).';
