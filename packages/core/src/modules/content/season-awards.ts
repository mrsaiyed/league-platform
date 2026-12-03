// The season's own awards every league starts with (step 2.305, P5 §4 "Awards"): five, in
// fixed words the admin renames, removes or adds to. Each has the old site's key, so a new
// league's five and a transfer's are the same rows (ids worked out from the league and the
// key, T-608): the old site's champion lands on the league's Championship. Their orders
// start at 100 (fix round 1): after any weekly award's, so none shares an order with a
// transfer's weekly awards (0 and 1); an award the admin adds goes after the last.
import type { AwardCadence } from './ports.ts';

export type StartingAward = {
  readonly key: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly cadence: AwardCadence;
};

export const startingSeasonAwards: readonly StartingAward[] = [
  { key: 'champ', name: 'Championship', sortOrder: 100, cadence: 'season' },
  { key: 'mvp', name: 'Most Valuable Player', sortOrder: 101, cadence: 'season' },
  { key: 'scoring', name: 'Scoring Leader', sortOrder: 102, cadence: 'season' },
  { key: 'playoffs_mvp', name: 'Playoffs MVP', sortOrder: 103, cadence: 'season' },
  { key: 'dpoy', name: 'Defensive Player of the Year', sortOrder: 104, cadence: 'season' },
];

/** How often an award may be given, as the forms send it. */
export const awardCadences: readonly AwardCadence[] = ['round', 'season'];
