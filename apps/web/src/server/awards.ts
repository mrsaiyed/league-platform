// A league's awards (step 2.282): what the awards page and the season's home read, and what
// League settings → Awards runs its read and its rename on.
import type {
  CommandDeps,
  ContentTx,
  PublicAwardWeek,
  PublicRoster,
  PublicSeasonWinner,
} from '@srleagues/core';

/** A season award's winner as the page draws it: a team with its roster (the champion card). */
export type SeasonHonourWinner =
  | Exclude<PublicSeasonWinner, { readonly kind: 'team' }>
  | { readonly kind: 'team'; readonly text: string; readonly roster: PublicRoster };

/** One of the season's own awards (step 2.305), as "Season awards" and the champion card draw it. */
export type SeasonHonour = {
  readonly typeName: string;
  readonly winners: readonly SeasonHonourWinner[];
};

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
  /**
   * The season's own awards (step 2.305: Championship, MVP and the rest), by the award's
   * order, a team winner with its roster as the public may see it (S-259), names by the
   * league's rules (T-81); undefined when the `site.awards` switch is off. The one read the
   * Awards page and a champion card block draw from.
   */
  readonly seasonHonoursOf: (
    leagueId: string,
    seasonId: string,
  ) => Promise<readonly SeasonHonour[] | undefined>;
  /** Whether the league's `site.awards` switch is on (an unreadable stored value: off). */
  readonly awardsShown: (leagueId: string) => Promise<boolean>;
};

/** Where no awards are kept (the made-up stand-in): none to show, none to change. */
export const noAwards: AwardsPorts = {
  deps: null,
  seasonAwardsOf: async () => undefined,
  seasonHonoursOf: async () => undefined,
  awardsShown: async () => false,
};
