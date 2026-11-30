// The statistics a transferred season keeps (step 2.273, S-239): the box score shows the
// columns the source export holds. The league's starting set ("Statistics kept", P7 §1)
// is kept when it already holds every one of them; otherwise the transfer gives the
// season the first wider set that does. 2-pointers need no set of their own: a game's
// lines show them beside 3-pointers when the season keeps 3-pointers and free throws, as
// a live game's do (T-754). Only a season the transfer gives its rules to (none saved) is
// set so, so a re-run never switches back on a column the admin switched off (as T-824
// for a season's state): each set stays the admin's to change in Season settings.
import type { SeasonRules } from '@srleagues/contracts';
import { boxScoreColumns } from '../games/index.ts';
import { sourceMinutesSlug, sourceStatisticKeys } from './plan-source-transfer.ts';
import type { SourceData } from './source-export-types.ts';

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

/** The statistic keys a season of that set shows, 2-pointers included as a game shows them. */
export function statisticsShownBy(set: StatSet): readonly string[] {
  const { statKeys } = boxScoreColumns(set);
  return statKeys.includes('fg3') && statKeys.includes('fg1') ? [...statKeys, 'fg2'] : statKeys;
}
