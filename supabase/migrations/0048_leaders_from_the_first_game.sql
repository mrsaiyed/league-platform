-- 0048: leaders from the first game (step 2.263, S-63 as changed by the founder on
-- 2026-11-30, T-856).
--
-- "Games needed to be ranked" (statistics.minimumGamesToRank, a league setting) now starts
-- at 0, no minimum, where it started at 3. The starting value lives in code (core's setting
-- declaration), not here: a league that never saved the setting keeps no row and reads the
-- starting value. So changing the starting value alone would move every league that kept
-- the old one from 3 to 0. The lead's choice is that a season made before keeps the number
-- it holds: this saves 3, as the league's own value, for every league that already has a
-- season and has saved no value of its own. A league with no season yet holds nothing, so
-- it starts at 0 like a new one. A value a league saved is never touched.
--
-- Run twice, it adds nothing the second time (the unique place index and "not exists").
-- The value is the setting's stored document, { version, value }, as setSetting saves it.

insert into public.setting_values (league_id, level, key, value)
select l.id, 'league', 'statistics.minimumGamesToRank', '{"version": 1, "value": 3}'::jsonb
from public.leagues l
where exists (select 1 from public.seasons s where s.league_id = l.id)
  and not exists (
    select 1
    from public.setting_values v
    where v.league_id = l.id
      and v.level = 'league'
      and v.key = 'statistics.minimumGamesToRank'
  );
