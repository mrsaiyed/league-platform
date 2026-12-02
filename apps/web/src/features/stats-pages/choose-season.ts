import type { PublicSeason } from '../../server/public-stats.ts';

/**
 * The season a page shows: the one `?season=` names (its short name in the address, P2 §4),
 * else the league's current season, else the newest. Undefined for a name that is not one of
 * the league's seasons (the page is then "not found") or when there are no seasons at all.
 *
 * A short name is unique per program only (0003): two programs' seasons made before step
 * 2.293 fix 1 (T-929) may share one. The name then gives the first `prefer` says yes to (an
 * admin screen's: a season of a program the person manages), else the first, which is the
 * newest in the order the lists keep.
 */
export function chooseSeason<S extends PublicSeason>(
  seasons: readonly S[],
  asked: string | undefined,
  prefer?: (season: S) => boolean,
): S | undefined {
  if (asked !== undefined && asked !== '') {
    const named = seasons.filter((s) => s.slug === asked);
    return (prefer === undefined ? undefined : named.find(prefer)) ?? named[0];
  }
  return seasons.find((s) => s.isCurrent) ?? seasons[0];
}

/**
 * Whether a season is a past one for a visitor (step 2.172, fix 1): any season but the one a
 * page shows without asking (chooseSeason with no name). The one rule the header's
 * past-season line and every date's year follow, so between seasons (no current one, S-103)
 * the newest season is not past on either.
 */
export function isPastSeason(
  seasons: readonly PublicSeason[],
  season: { readonly id: string } | undefined,
): boolean {
  const usual = chooseSeason(seasons, undefined);
  return season !== undefined && usual !== undefined && season.id !== usual.id;
}

/** The `?season=` value of a page's address: the first one given, if any. */
export function firstValue(value: string | readonly string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : value?.[0];
}
