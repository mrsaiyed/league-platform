// What the list of settings sections shows for Season, Game rules, Scoring and stats and
// Standings without being opened (step 2.267 part 2, design 2.270 §4): the shown season's
// name, and the first line of its game rules, of how its games are recorded and of its
// standings. Read for League settings' list, which takes it as a function (no cycle).
import { getSeason, type SeasonView } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import type { SectionValues } from '../settings-area/index.ts';
import { chooseSeason } from '../stats-pages/index.ts';
import { partFacts } from './part-words.ts';

/** The four values of one season, from the facts its parts already show. */
export function seasonValuesOf(season: SeasonView): SectionValues {
  const first = (part: 'game' | 'recording' | 'standings') => partFacts(part, season)[0]?.value;
  return {
    season: season.name,
    game: first('game'),
    scoring: first('recording'),
    standings: first('standings'),
  };
}

/** The current season's values (or the first season's), for whoever may read it; else none. */
export async function seasonSectionValues(view: LeagueView): Promise<SectionValues> {
  const ports = await webPorts();
  const context = commandContextOf(view.context);
  const holder = await ports.accessOf(context);
  const seasons = await ports.scheduleAdmin.seasonsOf(view.context.league.id, holder);
  const chosen = chooseSeason(seasons, undefined);
  if (chosen === undefined) return {};
  const read = await getSeason(context, { seasonId: chosen.id }, ports.adminSettings.seasons);
  return read.ok ? seasonValuesOf(read.value) : {};
}
