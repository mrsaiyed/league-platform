// Which season Admin → Teams works on (step 2.293, T-928). A league of several programs
// (P9 §2.1: a school's boys' and girls' teams, say) has a season per program, each with
// its own teams: the list follows the admin frame's `?season=`, among the seasons whose
// teams this person may manage; with none asked, the current one (the first, as the
// frame's picker chooses it). A season asked that is not theirs (another program's, for
// an admin limited to one) is said so, never swapped for another. A team's own page and
// its forms work on the team's own season, read by the teams module (teams.get_team), so
// an admin limited to one program is refused another program's team.
import type { ManagedSeason } from '../../server/admin-teams.ts';

export { formSeasonId, teamWithSeason } from '../../server/admin-team-season.ts';

export type TeamsSeasonChoice =
  /** The season the list shows. */
  | { readonly kind: 'season'; readonly season: ManagedSeason }
  /** A season was asked that is not one of theirs: said so, nothing of it shown. */
  | { readonly kind: 'not-yours' }
  /** They may manage no season's teams at all (or the league has none). */
  | { readonly kind: 'none' };

/** The `?season=` of a page's query, the first one given, if any. */
export function askedSeason(
  query: Readonly<Record<string, string | string[] | undefined>>,
): string | undefined {
  const value = query['season'];
  const first = typeof value === 'string' ? value : value?.[0];
  return first === undefined || first === '' ? undefined : first;
}

/** The season Teams shows for `asked` among `seasons` (pure, for its test). */
export function chooseTeamsSeason(
  seasons: readonly ManagedSeason[],
  asked: string | undefined,
): TeamsSeasonChoice {
  if (asked !== undefined) {
    const season = seasons.find((s) => s.slug === asked);
    return season === undefined ? { kind: 'not-yours' } : { kind: 'season', season };
  }
  const season = seasons.find((s) => s.isCurrent) ?? seasons[0];
  return season === undefined ? { kind: 'none' } : { kind: 'season', season };
}

/** Whether a team's program is worth naming: this person manages seasons of more than one. */
export function namesPrograms(seasons: readonly ManagedSeason[]): boolean {
  return new Set(seasons.map((s) => s.programId)).size > 1;
}
