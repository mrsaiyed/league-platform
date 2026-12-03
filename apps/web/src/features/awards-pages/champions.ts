// A league's champions by season (step 2.307 part c, C-5, S-312): what the champion card and
// the trophy blocks draw. A season's champion is the team given its first season award that
// went to a team, in the awards' own order (the Championship comes first unless the admin
// reorders them); a season with none has no champion. Names come from `seasonHonoursOf`,
// already shown or not by the league's rules (T-81): nothing here reads a name.
import type { PageDocument } from '@srleagues/contracts';
import type { SeasonHonour, SeasonHonourWinner } from '../../server/awards.ts';

/** A team given a season award, with its roster as the public may see it. */
export type ChampionTeam = Extract<SeasonHonourWinner, { readonly kind: 'team' }>;

/** One season's champion, as the champion card and the trophy draw it. */
export type SeasonChampion = {
  readonly seasonSlug: string;
  readonly seasonName: string;
  /** The award that made it champion ("Championship"). */
  readonly award: string;
  readonly team: ChampionTeam;
};

/** The season's champion from its own awards, or undefined when no award went to a team. */
export function championOf(
  honours: readonly SeasonHonour[],
): { readonly award: string; readonly team: ChampionTeam } | undefined {
  for (const honour of honours) {
    const team = honour.winners.find((w): w is ChampionTeam => w.kind === 'team');
    if (team !== undefined) return { award: honour.typeName, team };
  }
  return undefined;
}

type Season = { readonly id: string; readonly slug: string; readonly name: string };

/**
 * Every season's champion, in the seasons' order (the season picker's: newest first). A
 * league whose awards are off (the read answers undefined) has none.
 */
export async function championsOf(
  leagueId: string,
  seasons: readonly Season[],
  honoursOf: (leagueId: string, seasonId: string) => Promise<readonly SeasonHonour[] | undefined>,
): Promise<readonly SeasonChampion[]> {
  const read = await Promise.all(seasons.map((season) => honoursOf(leagueId, season.id)));
  return seasons.flatMap((season, n) => {
    const champion = championOf(read[n] ?? []);
    return champion === undefined
      ? []
      : [{ seasonSlug: season.slug, seasonName: season.name, ...champion }];
  });
}

/** The season a champion card shows: the one named, else the newest with a champion. */
export function championShown(
  champions: readonly SeasonChampion[],
  season: string | undefined,
): SeasonChampion | undefined {
  return season === undefined ? champions[0] : champions.find((c) => c.seasonSlug === season);
}

/** Whether a page holds a block drawn from the champions (hidden ones too: Edit site shows them). */
export function pageHoldsChampions(page: PageDocument): boolean {
  return page.sections.some(
    (block) =>
      block.type === 'champion-card' ||
      block.type === 'trophy' ||
      // The banner's "Reigning champions" plate (step 2.316).
      (block.type === 'banner' && block.options.champion === true),
  );
}
