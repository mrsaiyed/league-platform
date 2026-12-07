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

type Season = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly isCurrent?: boolean;
};

/**
 * The seasons newest first, as the league decides which season a page shows without asking
 * (chooseSeason, findPublicSeason): its current season first, then the rest in the order
 * given (the season picker's: start date, newest first). Never by name: a league whose
 * seasons have no dates ("Practice Season 1", "Practice Season 2") still has the current
 * one as the newest (step 2.316 fix 1).
 */
export function newestSeasonsFirst<S extends Season>(seasons: readonly S[]): readonly S[] {
  return [
    ...seasons.filter((season) => season.isCurrent === true),
    ...seasons.filter((season) => season.isCurrent !== true),
  ];
}

/**
 * The league's own name and logo address as the trophy's plaque carries them (step 2.349):
 * the name from the league's site, the logo address (built by the address helper) when the
 * league keeps a logo, else null.
 */
export type LeagueMark = { readonly name: string; readonly crest: string | null };

/**
 * Every season's champion, newest season first (newestSeasonsFirst), so the first is the
 * reigning champion. A league whose awards are off (the read answers undefined) has none.
 */
export async function championsOf(
  leagueId: string,
  seasons: readonly Season[],
  honoursOf: (leagueId: string, seasonId: string) => Promise<readonly SeasonHonour[] | undefined>,
): Promise<readonly SeasonChampion[]> {
  const ordered = newestSeasonsFirst(seasons);
  const read = await Promise.all(ordered.map((season) => honoursOf(leagueId, season.id)));
  return ordered.flatMap((season, n) => {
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
