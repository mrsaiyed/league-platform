// What a league's pages look like and are called (T-90, P5 §2): its design document and
// its display name. They come from a source by league id, one of the web app's ports
// (`leagueSites`): on the made-up stand-in its made-up leagues' names and designs; on the
// database the league's own name, as its owner saved it (step 2.93 part 3, record 070),
// and the design of its latest published site release (T3 §10, step 2.187, record 073).
// A league with no release, or whose stored design does not pass the schema, gets the
// neutral starting design; so does a league the source does not know, which also takes
// its short name.
import type { LeagueWording, PagesDocument } from '@srleagues/contracts';
import type { LeagueTexts } from '@srleagues/core';
import type { DesignDocument } from '@srleagues/site';
import { neutralStartingDesign, startingDesign } from '@srleagues/site';
import { cache } from 'react';
import { webPorts } from './container.ts';
import { keepLeagueWording } from './messages.ts';

export type LeagueSite = {
  /** The league's own name, shown first in the header (U-8). It can be in any script (T-188). */
  readonly name: string;
  readonly design: DesignDocument;
  /** The league's own words (step 2.139): "Conference" for a division, and so on. */
  readonly wording?: LeagueWording | undefined;
  /** The league's own site texts (step 2.285), with the contact email they are shown with. */
  readonly texts?: LeagueSiteTexts | undefined;
  /** The league's published pages (step 2.307): absent, every page in its default (T-937). */
  readonly pages?: PagesDocument | undefined;
};

/** The league's own site texts (step 2.285), and its contact email, for its public pages. */
export type LeagueSiteTexts = LeagueTexts & { readonly contactEmail: string | null };

/** What a source knows of a league: its name, and its design when one is saved. */
export type FoundSite = {
  readonly name: string;
  readonly design?: DesignDocument | undefined;
  readonly wording?: LeagueWording | undefined;
  readonly texts?: LeagueSiteTexts | undefined;
  readonly pages?: PagesDocument | undefined;
};

/** Where a league's name and design are read from, by league id. */
export type LeagueSiteSource = (leagueId: string) => FoundSite | undefined;

/** The same, where the answer may have to be read first (the database). */
export type LeagueSiteLookup = (
  leagueId: string,
) => FoundSite | undefined | Promise<FoundSite | undefined>;

/** The source a running server draws its leagues' pages from: its ports' own. */
export async function leagueSites(): Promise<LeagueSiteLookup> {
  return (await webPorts()).leagueSites;
}

/** A league's name and design, read from `lookup` (the ports' own, or a stand-in's source). */
export async function siteOf(
  league: { readonly id: string; readonly slug: string },
  lookup: LeagueSiteLookup,
): Promise<LeagueSite> {
  return siteFrom(league, await lookup(league.id));
}

/**
 * A league's name and design for this request, read once however many of its frames and
 * screens ask (React cache, one per request): the league's layout, the admin's frame and
 * the refusal screen that Next.js draws into every page (step 2.157).
 */
export const siteOfThisRequest = cache(
  async (leagueId: string, slug: string): Promise<LeagueSite> => {
    const site = await siteOf({ id: leagueId, slug }, await leagueSites());
    // Every message of this request is worded in the league's own words (step 2.139).
    keepLeagueWording(site.wording);
    return site;
  },
);

function siteFrom(league: { readonly slug: string }, found: FoundSite | undefined): LeagueSite {
  return {
    name: found?.name ?? league.slug,
    design: found?.design ?? startingDesign(neutralStartingDesign),
    ...(found?.wording === undefined ? {} : { wording: found.wording }),
    ...(found?.texts === undefined ? {} : { texts: found.texts }),
    ...(found?.pages === undefined ? {} : { pages: found.pages }),
  };
}
