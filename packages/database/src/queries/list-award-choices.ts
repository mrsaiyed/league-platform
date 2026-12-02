// Whom and when an award may be given in a season (step 2.305), in the scope's league: its
// rounds, its teams not in the bin, and the people holding a place on them (not in the bin),
// by name as staff see it. Bounded by one season.
import type { AwardChoices } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listAwardChoices(
  scope: LeagueScope,
  seasonId: string,
): Promise<AwardChoices> {
  const trx = transactionOf(scope);
  // Bounded: one season's rounds, a few dozen.
  const rounds = await trx
    .selectFrom('rounds')
    .select(['id', 'number', 'label'])
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .orderBy('number')
    .orderBy('id')
    .execute();
  // Bounded: one season's teams.
  const teams = await trx
    .selectFrom('teams')
    .select(['id', 'name'])
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('deleted_at', 'is', null)
    .orderBy('name')
    .orderBy('id')
    .execute();
  // Bounded: the people on one season's rosters.
  const people = await trx
    .selectFrom('roster_entries')
    .innerJoin('teams', (join) =>
      join
        .onRef('teams.league_id', '=', 'roster_entries.league_id')
        .onRef('teams.id', '=', 'roster_entries.team_id'),
    )
    .innerJoin('people', (join) =>
      join
        .onRef('people.league_id', '=', 'roster_entries.league_id')
        .onRef('people.id', '=', 'roster_entries.person_id'),
    )
    .select(['people.id as id', 'people.first_name as first_name', 'people.last_name as last_name'])
    .distinct()
    // One league filter, on the roster places: the joins on league_id hold the teams and
    // people to it, so a second filter on teams would only repeat it, and the two-league
    // check could not see either taken out (step 2.305).
    .where('roster_entries.league_id', '=', scope.leagueId)
    .where('teams.season_id', '=', seasonId)
    .where('teams.deleted_at', 'is', null)
    .where('people.deleted_at', 'is', null)
    .orderBy('people.first_name')
    .orderBy('people.last_name')
    .orderBy('people.id')
    .execute();
  return {
    rounds: rounds.map((r) => ({ id: r.id, number: r.number, label: r.label })),
    teams: teams.map((t) => ({ id: t.id, name: t.name })),
    people: people.map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}`.trim() })),
  };
}
