// The statistics a transferred season keeps (step 2.273, S-239): the box score shows the
// columns the source export holds. The league's starting set ("Statistics kept", P7 §1)
// is kept when it already holds every one of them; otherwise the transfer gives the
// season the first wider set that does. 2-pointers and minutes, which no set names, go
// into the season's own named list (sourceStatisticsNamed, fix 1), the one list the box
// score and the statistics page both show. Only a season the transfer gives its rules to (none saved) is
// set so, so a re-run never switches back on a column the admin switched off (as T-824
// for a season's state): each set stays the admin's to change in Season settings.
import type { SeasonRules } from '@srleagues/contracts';
import { boxScoreColumns } from '../games/index.ts';
import { sourceMinutesSlug, sourceStatisticKeys } from './plan-source-transfer.ts';
import type { SourceData, SourceGame, SourceGameStat } from './source-export-types.ts';

type StatSet = SeasonRules['statistics'];

/** Narrowest to widest: each holds the one before it. */
const widening: readonly StatSet[] = [
  'points-only',
  'points-fouls',
  'standard',
  'standard-turnovers',
  'full',
];

/** The statistics the source keeps, as platform keys, and whether it keeps minutes. */
export function sourceStatisticsHeld(data: Pick<SourceData, 'statDefinitions'>): {
  readonly keys: readonly string[];
  readonly minutes: boolean;
} {
  const keys = new Set<string>();
  let minutes = false;
  for (const definition of data.statDefinitions) {
    if (definition.slug === sourceMinutesSlug) minutes = true;
    const key = sourceStatisticKeys[definition.slug];
    if (key !== undefined) keys.add(key);
  }
  return { keys: [...keys], minutes };
}

/** Whether a set shows every column held (2-pointers with 3-pointers and free throws). */
function holds(set: StatSet, held: ReturnType<typeof sourceStatisticsHeld>): boolean {
  const { statKeys, minutes } = boxScoreColumns(set);
  if (held.minutes && !minutes) return false;
  return held.keys.every((key) =>
    key === 'fg2' ? statKeys.includes('fg3') && statKeys.includes('fg1') : statKeys.includes(key),
  );
}

/**
 * The set a transferred season keeps: `starting` when it holds every column the source
 * does, else the first wider set that holds them all (never a narrower one).
 */
export function sourceStatisticsSet(
  starting: StatSet,
  data: Pick<SourceData, 'statDefinitions'>,
): StatSet {
  const held = sourceStatisticsHeld(data);
  if (holds(starting, held)) return starting;
  const from = widening.indexOf(starting);
  return widening.slice(from + 1).find((set) => holds(set, held)) ?? starting;
}

/**
 * The season's own named list of statistics ("Statistics kept", P7 §1) a transferred
 * season keeps (step 2.273, fix 1, S-239): the set's columns, with 2-pointers beside
 * 3-pointers and minutes first when the export holds them and the set does not name
 * them. Empty when the set alone keeps everything the export holds, so the season keeps
 * no list of its own. The box score and the statistics page both draw from it
 * (statisticsKept, L7); the admin's next save of "Statistics kept" replaces it (T-393).
 */
export function sourceStatisticsNamed(
  set: StatSet,
  data: Pick<SourceData, 'statDefinitions'>,
): readonly string[] {
  const held = sourceStatisticsHeld(data);
  const { statKeys } = boxScoreColumns(set);
  const twos = held.keys.includes('fg2') && !statKeys.includes('fg2');
  if (!held.minutes && !twos) return [];
  const keys = statKeys.flatMap((key) => (key === 'fg3' && twos ? [key, 'fg2'] : [key]));
  const withTwos = twos && !keys.includes('fg2') ? [...keys, 'fg2'] : keys;
  return [...(held.minutes ? ['minutes'] : []), ...withTwos];
}

/**
 * What one season of the export holds (step 2.275, S-244, T-841). The source's current
 * (running) season keeps every statistic the export defines, so the games it still has to
 * score have their columns (fix 1, M1). A finished season keeps the statistics its own games
 * hold: a row of a counted statistic (fouls, 2-pointers) counts even at 0, a real value; a
 * minutes row counts only above 0, as the old site wrote 0 for minutes it did not keep (M2).
 * A finished season with nothing at all keeps every statistic the export defines.
 */
export function sourceStatisticsOfSeason(
  data: Pick<SourceData, 'statDefinitions'> & {
    readonly games: readonly Pick<SourceGame, 'id' | 'seasonId'>[];
    readonly gameStats: readonly Pick<SourceGameStat, 'gameId' | 'statDefinitionId' | 'value'>[];
  },
  season: { readonly sourceId: string; readonly current: boolean },
): Pick<SourceData, 'statDefinitions'> {
  if (season.current) return { statDefinitions: data.statDefinitions };
  const minutes = new Set(
    data.statDefinitions.filter((d) => d.slug === sourceMinutesSlug).map((d) => d.id),
  );
  const games = new Set(data.games.filter((g) => g.seasonId === season.sourceId).map((g) => g.id));
  const used = new Set(
    data.gameStats
      .filter((s) => games.has(s.gameId) && (s.value !== 0 || !minutes.has(s.statDefinitionId)))
      .map((s) => s.statDefinitionId),
  );
  if (used.size === 0) return { statDefinitions: data.statDefinitions };
  return { statDefinitions: data.statDefinitions.filter((d) => used.has(d.id)) };
}

/**
 * The set and the named list a transferred season with no rules saved is given (step
 * 2.275): from what that season holds (sourceStatisticsOfSeason), never narrower than
 * the league's starting set.
 */
export function sourceSeasonStatistics(
  starting: StatSet,
  data: Parameters<typeof sourceStatisticsOfSeason>[0],
  season: Parameters<typeof sourceStatisticsOfSeason>[1],
): { readonly set: StatSet; readonly named: readonly string[] } {
  const held = sourceStatisticsOfSeason(data, season);
  const set = sourceStatisticsSet(starting, held);
  return { set, named: sourceStatisticsNamed(set, held) };
}
