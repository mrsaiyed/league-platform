// A league's sponsors (step 2.283): what the home's list and the sponsors page read, and what
// League settings → Your site runs its read and its changes on.
import { leagueUrl, type CommandDeps, type ContentTx, type LogosTx } from '@srleagues/core';

/** A sponsor as the public site shows it: by name, with its link and its tier's words. */
export type PublicSponsor = {
  readonly name: string;
  /** An http(s) address only (the commands refuse any other), or null. */
  readonly link: string | null;
  readonly tier: string;
  /** The division it sponsors, or null for the whole season. */
  readonly divisionName: string | null;
  /** Its one small logo's id (step 2.323, S-328), or null: drawn from the league's logo address. */
  readonly logoId: string | null;
};

/** A sponsor as a page draws it: its logo's address built by the address helper (T-34), or null. */
export type ShownSponsor = Omit<PublicSponsor, 'logoId'> & { readonly logo: string | null };

/** The league's sponsors with each logo's address, built by the one address helper (T-34). */
export function shownSponsors(
  league: Parameters<typeof leagueUrl>[0],
  sponsors: readonly PublicSponsor[],
): readonly ShownSponsor[] {
  return sponsors.map(({ logoId, ...sponsor }) => ({
    ...sponsor,
    logo: logoId === null ? null : leagueUrl(league, 'logo', { logo: logoId }),
  }));
}

export type SponsorsPorts = {
  /**
   * The content commands' transaction, with the logos' store for a sponsor's logo (step
   * 2.323); null where no sponsors are kept (the made-up stand-in).
   */
  readonly deps: CommandDeps<ContentTx & LogosTx> | null;
  /**
   * The sponsors of the season a page shows, in their order; empty when it has none, and
   * undefined when the league's `site.sponsors` switch is off.
   */
  readonly seasonSponsorsOf: (
    leagueId: string,
    seasonId: string,
  ) => Promise<readonly PublicSponsor[] | undefined>;
  /** Whether the league's `site.sponsors` switch is on (an unreadable stored value: off). */
  readonly sponsorsShown: (leagueId: string) => Promise<boolean>;
  /**
   * The seasons League settings → Your site lists sponsors of (step 2.283 fix 1): the
   * league's current seasons first (one per program at most, T3 §12, listed even with none
   * so one can be added), then every other season not in the bin that has a sponsor,
   * newest first, so a past season's wrong sponsor can be mended. Each with its program's
   * name and its divisions. Only names: each season's sponsors are read by
   * `content.read_sponsors`, which checks who may.
   */
  readonly sponsorSeasonsOf: (leagueId: string) => Promise<readonly SponsorSeason[]>;
};

/** A season, as League settings names it, with the divisions a sponsor may be of. */
export type SponsorSeason = {
  readonly id: string;
  readonly name: string;
  readonly programName: string;
  readonly isCurrent: boolean;
  readonly divisions: readonly { readonly id: string; readonly name: string }[];
};

/** Where no sponsors are kept (the made-up stand-in): none to show, none to change. */
export const noSponsors: SponsorsPorts = {
  deps: null,
  seasonSponsorsOf: async () => undefined,
  sponsorsShown: async () => false,
  sponsorSeasonsOf: async () => [],
};
