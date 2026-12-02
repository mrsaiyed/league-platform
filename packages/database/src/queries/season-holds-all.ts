// Whether every given round and team is the season's, in the scope's league (step 2.282,
// fix 1): an award is brought only onto its own season's rounds and teams, and to a person
// who holds a roster place on one of its teams (2.299). A team in the bin, and a place on
// it, still belong to the season. Empty lists answer yes.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function seasonHoldsAll(
  scope: LeagueScope,
  seasonId: string,
  parts: {
    readonly roundIds: readonly string[];
    readonly teamIds: readonly string[];
    readonly personIds: readonly string[];
  },
): Promise<boolean> {
  const trx = transactionOf(scope);
  const roundIds = [...new Set(parts.roundIds)];
  const teamIds = [...new Set(parts.teamIds)];
  const personIds = [...new Set(parts.personIds)];
  if (roundIds.length > 0) {
    const rounds = await trx
      .selectFrom('rounds')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('league_id', '=', scope.leagueId)
      .where('season_id', '=', seasonId)
      .where('id', 'in', roundIds)
      .executeTakeFirstOrThrow();
    if (Number(rounds.n) !== roundIds.length) return false;
  }
  if (teamIds.length > 0) {
    const teams = await trx
      .selectFrom('teams')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('league_id', '=', scope.leagueId)
      .where('season_id', '=', seasonId)
      .where('id', 'in', teamIds)
      .executeTakeFirstOrThrow();
    if (Number(teams.n) !== teamIds.length) return false;
  }
  if (personIds.length > 0) {
    const people = await trx
      .selectFrom('roster_entries')
      .innerJoin('teams', (join) =>
        join
          .onRef('teams.league_id', '=', 'roster_entries.league_id')
          .onRef('teams.id', '=', 'roster_entries.team_id'),
      )
      .select((eb) => eb.fn.count<string>('roster_entries.person_id').distinct().as('n'))
      // The join ties the team to the place's league, so this one filter fences both.
      .where('roster_entries.league_id', '=', scope.leagueId)
      .where('teams.season_id', '=', seasonId)
      .where('roster_entries.person_id', 'in', personIds)
      .executeTakeFirstOrThrow();
    if (Number(people.n) !== personIds.length) return false;
  }
  return true;
}
