// The season's own awards every league starts with (step 2.305, P5 §4 "Awards"): five, in
// fixed words the admin renames, removes or adds to. Each has the old site's key, so a new
// league's five and a transfer's are the same rows (ids worked out from the league and the
// key, T-608): the old site's champion lands on the league's Championship.
import type { AwardCadence } from './ports.ts';

export type StartingAward = {
  readonly key: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly cadence: AwardCadence;
};

export const startingSeasonAwards: readonly StartingAward[] = [
  { key: 'champ', name: 'Championship', sortOrder: 0, cadence: 'season' },
  { key: 'mvp', name: 'Most Valuable Player', sortOrder: 1, cadence: 'season' },
  { key: 'scoring', name: 'Scoring Leader', sortOrder: 2, cadence: 'season' },
  { key: 'playoffs_mvp', name: 'Playoffs MVP', sortOrder: 3, cadence: 'season' },
  { key: 'dpoy', name: 'Defensive Player of the Year', sortOrder: 4, cadence: 'season' },
];

/** How often an award may be given, as the forms send it. */
export const awardCadences: readonly AwardCadence[] = ['round', 'season'];
