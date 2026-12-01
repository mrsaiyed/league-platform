-- 0048: leaders from the first game (step 2.263, S-63 as changed by the founder on
-- 2026-11-30, T-856).
--
-- "Games needed to be ranked" (statistics.minimumGamesToRank, a league setting) now starts
-- at 0, no minimum, where it started at 3. The starting value lives in code (core's setting
-- declaration), not here: a league that never saved the setting keeps no row and reads the
-- starting value. So changing the starting value alone would move every league that kept
-- the old one from 3 to 0. A league made before keeps 3, for its current and new seasons
-- (S-248, decided for you): this saves 3, as the league's own value, for every league that
-- already has a season and has saved no value of its own. A league with no season yet holds
-- nothing, so it starts at 0 like a new one. Nor does a league still exactly as the internal
-- tool makes it (league_removal_problems finds nothing, 0017/0030): nobody has done anything
-- in it, so it starts at 0 like a new one, and it can still be removed, which a saved
-- setting would refuse (step 2.263, fix 1). A value a league saved is never touched.
--
-- Run twice, it adds nothing the second time (the unique place index and "not exists").
-- The value is the setting's stored document, { version, value }, as setSetting saves it.

-- It must see every league and season: run by a role that row-level security still fences
-- (the tables' fence is forced), the selects below could see too few leagues, and those
-- left out would quietly drop to 0. So it refuses first under such a role (step 2.263 review).
select public.require_view_of_every_league();

insert into public.setting_values (league_id, level, key, value)
select l.id, 'league', 'statistics.minimumGamesToRank', '{"version": 1, "value": 3}'::jsonb
from public.leagues l
where exists (select 1 from public.seasons s where s.league_id = l.id)
  and cardinality(public.league_removal_problems(l.id)) > 0
  and not exists (
    select 1
    from public.setting_values v
    where v.league_id = l.id
      and v.level = 'league'
      and v.key = 'statistics.minimumGamesToRank'
  );
