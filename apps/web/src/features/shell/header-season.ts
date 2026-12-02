// The season picker of the header (docs/build/DESIGN.md, section 4, line 8): which season
// it shows as chosen, and where choosing another one goes. It is on every page of the menu,
// because each of those is a page of one season. On one of the menu's own pages a new season
// shows the same page, keeping the page's other choices (a team, a round, per game or
// totals). On a team's page it stays on the team, whose page goes to the season's Teams
// list when the team did not play it (step 2.172); on any other page under one it goes to
// that menu page. Pages off the menu (a game, the admin) have no picker.
//
// While a past season is chosen (step 2.172, P2 section 4: a past season is the same
// address with its season) the menu's links keep it, and a line under the header says so
// with a link back to the current season.
import { leagueUrl, type LeagueAddressee } from '@srleagues/core';
import type { PublicSeason } from '../../server/public-stats.ts';
import { chooseSeason, isPastSeason } from '../stats-pages/index.ts';
import { menuPageAt } from './current-menu-page.ts';

export type HeaderSeason = {
  /** Where the picker's form goes: built by the address helper, never by hand. */
  readonly action: string;
  /** The short name of the season the page shows. */
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  /** The page's other choices, carried along. */
  readonly keep: Readonly<Record<string, string>>;
  /**
   * A past season chosen in the address: its name, its short name (which the menu's links
   * carry), and the same page in the season a visitor gets without asking. Null otherwise.
   */
  readonly past: {
    readonly name: string;
    readonly slug: string;
    readonly currentHref: string;
  } | null;
};

/** A choice in the address worth carrying: a plain name, and not the season itself. */
const carried = /^[a-z][a-z0-9_-]{0,31}$/i;
const mostCarried = 8;

/**
 * The header's picker for the address as it arrived, or null when there is nothing to pick:
 * fewer than two seasons, or a page that is not of the menu.
 */
export function headerSeason(
  league: LeagueAddressee,
  path: string,
  seasons: readonly PublicSeason[],
): HeaderSeason | null {
  if (seasons.length < 2) return null;
  const at = menuPageAt(league, path);
  if (at === null) return null;
  const query = new URLSearchParams(path.split('#')[0]?.split('?')[1] ?? '');
  // A season the league does not have is "not found" on the page; the picker then shows the
  // season a visitor would get without asking.
  const shown =
    chooseSeason(seasons, query.get('season') ?? undefined) ?? chooseSeason(seasons, undefined);
  const usual = chooseSeason(seasons, undefined);
  if (shown === undefined || usual === undefined) return null;
  const keep = new Map<string, string>();
  if (at.exact) {
    for (const [name, value] of query) {
      if (keep.size >= mostCarried) break;
      if (name !== 'season' && carried.test(name) && value !== '' && !keep.has(name)) {
        keep.set(name, value);
      }
    }
  }
  const team = at.page === 'teams' && !at.exact ? teamOf(league, path) : undefined;
  const action =
    team === undefined ? leagueUrl(league, at.page) : leagueUrl(league, 'team', { team });
  const kept = Object.fromEntries(keep);
  const past = !isPastSeason(seasons, shown)
    ? null
    : {
        name: shown.name,
        slug: shown.slug,
        // A team's page is asked for the usual season by name: the team may not have
        // played it, and only an asked season sends that to the Teams list.
        currentHref:
          team === undefined
            ? leagueUrl(league, at.page, { query: kept })
            : leagueUrl(league, 'team', { team, season: usual.slug }),
      };
  return {
    action,
    value: shown.slug,
    options: seasons.map((season) => ({ value: season.slug, label: season.name })),
    keep: kept,
    past,
  };
}

/** The team's short name of a team's page (`/{league}/teams/{team}`), else undefined. */
function teamOf(league: LeagueAddressee, path: string): string | undefined {
  const base = leagueUrl(league, 'teams').toLowerCase();
  const bare = path.split(/[?#]/)[0] ?? '';
  if (!bare.toLowerCase().startsWith(`${base}/`)) return undefined;
  const rest = bare.slice(base.length + 1).replace(/\/+$/, '');
  if (rest === '' || rest.includes('/')) return undefined;
  try {
    const team = decodeURIComponent(rest);
    return team === '.' || team === '..' ? undefined : team;
  } catch {
    return undefined;
  }
}

/**
 * Whether the season the address shows keeps statistics (step 2.291, S-293): not one of a
 * sport with no tracker, whose menu has no "Stats". The season chosen in the address, else
 * the one a visitor gets without asking; with none, statistics are kept (nothing to hide).
 */
export function shownSeasonKeepsStats(path: string, seasons: readonly PublicSeason[]): boolean {
  const query = new URLSearchParams(path.split('#')[0]?.split('?')[1] ?? '');
  const shown =
    chooseSeason(seasons, query.get('season') ?? undefined) ?? chooseSeason(seasons, undefined);
  return shown?.finalScoreOnly !== true;
}
