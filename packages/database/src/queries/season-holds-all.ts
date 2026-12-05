// Whether every given round and team is the season's, in the scope's league (step 2.282,
// fix 1): an award is brought only onto its own season's rounds and teams, and to a person
// who holds a roster place on one of its teams (2.299). A team in the bin, and a place on
// it, still belong to the season, unless `notBinned` asks otherwise: giving or changing an
// award by hand (fix round 1 of 2.305) refuses a team or a person in the bin. Empty lists
// answer yes.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function seasonHoldsAll(
  scope: LeagueScope,
  seasonId: string,
  parts: {
    readonly roundIds: readonly string[];
    readonly teamIds: readonly string[];
    readonly personIds: readonly string[];
    /** Refuse a team, or a person or a place on a team, in the bin. */
    readonly notBinned?: boolean;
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
    let teamsOf = trx
      .selectFrom('teams')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('league_id', '=', scope.leagueId)
      .where('season_id', '=', seasonId)
      .where('id', 'in', teamIds);
    if (parts.notBinned === true) teamsOf = teamsOf.where('deleted_at', 'is', null);
    const teams = await teamsOf.executeTakeFirstOrThrow();
    if (Number(teams.n) !== teamIds.length) return false;
  }
  if (personIds.length > 0) {
    let peopleOf = trx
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
      .select((eb) => eb.fn.count<string>('roster_entries.person_id').distinct().as('n'))
      // The joins tie the team and the person to the place's league: this one filter fences all.
      .where('roster_entries.league_id', '=', scope.leagueId)
      .where('teams.season_id', '=', seasonId)
      .where('roster_entries.person_id', 'in', personIds);
    if (parts.notBinned === true) {
      peopleOf = peopleOf
        .where('teams.deleted_at', 'is', null)
        .where('people.deleted_at', 'is', null);
    }
    const people = await peopleOf.executeTakeFirstOrThrow();
    if (Number(people.n) !== personIds.length) return false;
  }
  return true;
}
