// The old site's names that matched nobody, kept on their awards, in the scope's league
// (step 2.282): for League settings → Awards alone (T-921), newest season first. A season
// in the bin is listed too, said so, so its kept names can still be taken away (2.299).
import type { KeptAwardNote } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listKeptAwardNotes(scope: LeagueScope): Promise<readonly KeptAwardNote[]> {
  // Bounded: the league's kept names, a few per week of an old site's seasons; all are shown.
  const rows = await transactionOf(scope)
    .selectFrom('awards')
    .innerJoin('award_types', (join) =>
      join
        .onRef('award_types.league_id', '=', 'awards.league_id')
        .onRef('award_types.id', '=', 'awards.award_type_id'),
    )
    .innerJoin('seasons', (join) =>
      join
        .onRef('seasons.league_id', '=', 'awards.league_id')
        .onRef('seasons.id', '=', 'awards.season_id'),
    )
    .leftJoin('rounds', (join) =>
      join
        .onRef('rounds.league_id', '=', 'awards.league_id')
        .onRef('rounds.id', '=', 'awards.round_id'),
    )
    .select([
      'awards.id as award_id',
      'seasons.name as season_name',
      'rounds.number as round_number',
      'award_types.name as type_name',
      'awards.note as note',
      'seasons.deleted_at as season_deleted_at',
    ])
    .where('awards.league_id', '=', scope.leagueId)
    .where('awards.note', 'is not', null)
    .where('awards.removed_at', 'is', null)
    .orderBy('seasons.created_at', 'desc')
    .orderBy(sql`rounds.number desc nulls last`)
    .orderBy('award_types.sort_order')
    .orderBy('awards.id')
    .execute();
  return rows.map((row) => ({
    awardId: row.award_id,
    seasonName: row.season_name,
    roundNumber: row.round_number,
    typeName: row.type_name,
    note: row.note ?? '',
    seasonInBin: row.season_deleted_at !== null,
  }));
}
