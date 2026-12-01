// What the list of settings sections shows for Season, Game rules, Scoring and stats and
// Standings without being opened (step 2.267 part 2, design 2.270 §4): the shown season's
// name, and its game rules, how its games are recorded and how its table ranks, each in a
// few words (part 3). Read for League settings' list, which takes it as a function (no cycle).
import { getSeason, type SeasonView } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import type { SectionValues } from '../settings-area/index.ts';
import { chooseSeason } from '../stats-pages/index.ts';
import { partValue } from './part-words.ts';

/** The four values of one season, from the facts its parts already show. */
export function seasonValuesOf(season: SeasonView): SectionValues {
  return {
    season: season.name,
    game: partValue('game', season),
    scoring: partValue('recording', season),
    standings: partValue('standings', season),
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
