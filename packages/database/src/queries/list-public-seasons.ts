// The seasons a visitor can pick from (P2 §4, `?season=`): running and finished ones,
// newest first. A season still being set up, or in the bin, is not offered. Built
// field by field for the season picker (T-29), each with the id the other public
// queries take (step 2.93: the web app's seasons port).
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import type { FoundPublicSeason } from './find-public-season.ts';
import { publicSeasonStatuses } from '../db/shown-statuses.ts';

/** A season as the picker lists it, with its program's sport key (step 2.291). */
export type ListedPublicSeason = FoundPublicSeason & { readonly sportKey: string };

export async function listPublicSeasons(scope: LeagueScope): Promise<ListedPublicSeason[]> {
  // Bounded: the league's running and finished seasons, a few a year.
  const rows = await transactionOf(scope)
    .selectFrom('seasons')
    .innerJoin('programs', (join) =>
      join
        .onRef('programs.league_id', '=', 'seasons.league_id')
        .onRef('programs.id', '=', 'seasons.program_id'),
    )
    .select([
      'seasons.id as id',
      'seasons.slug as slug',
      'seasons.name as name',
      'programs.slug as program_slug',
      'programs.sport_key as sport_key',
      'seasons.status as status',
      'seasons.is_current as is_current',
      sql<string | null>`to_char(seasons.starts_on, 'YYYY-MM-DD')`.as('starts_on'),
      sql<string | null>`to_char(seasons.ends_on, 'YYYY-MM-DD')`.as('ends_on'),
    ])
    .where('seasons.league_id', '=', scope.leagueId)
    .where('seasons.deleted_at', 'is', null)
    .where('seasons.status', 'in', publicSeasonStatuses)
    .where('programs.deleted_at', 'is', null)
    .orderBy(sql`seasons.starts_on desc nulls last`)
    // Seasons with no start day: the newer made first, then by name (step 2.322).
    .orderBy(sql`seasons.created_at desc`)
    .orderBy('seasons.name')
    .orderBy('seasons.id')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    programSlug: row.program_slug,
    status: row.status === 'completed' ? 'completed' : 'active',
    isCurrent: row.is_current,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    sportKey: row.sport_key,
  }));
}
