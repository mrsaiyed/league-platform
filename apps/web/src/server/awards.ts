// A league's awards (step 2.282): what the awards page and the season's home read, and what
// League settings → Awards runs its read and its rename on.
import type { CommandDeps, ContentTx, PublicAwardWeek } from '@srleagues/core';

export type AwardsPorts = {
  /** The content commands' transaction; null where no awards are kept (the made-up stand-in). */
  readonly deps: CommandDeps<ContentTx> | null;
  /**
   * The season's awards by week, newest first, names by the league's rules (T-81, T-921);
   * empty when the season has none, and undefined when the league's `site.awards` switch
   * is off.
   */
  readonly seasonAwardsOf: (
    leagueId: string,
    seasonId: string,
  ) => Promise<readonly PublicAwardWeek[] | undefined>;
  /** Whether the league's `site.awards` switch is on (an unreadable stored value: off). */
  readonly awardsShown: (leagueId: string) => Promise<boolean>;
};

/** Where no awards are kept (the made-up stand-in): none to show, none to change. */
export const noAwards: AwardsPorts = {
  deps: null,
  seasonAwardsOf: async () => undefined,
  awardsShown: async () => false,
};
