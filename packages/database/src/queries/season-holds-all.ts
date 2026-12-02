// Whether every given round and team is the season's, in the scope's league (step 2.282,
// fix 1): an award is brought only onto its own season's rounds and teams. A team in the
// bin still belongs to its season. Empty lists answer yes.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function seasonHoldsAll(
  scope: LeagueScope,
  seasonId: string,
  parts: { readonly roundIds: readonly string[]; readonly teamIds: readonly string[] },
): Promise<boolean> {
  const trx = transactionOf(scope);
  const roundIds = [...new Set(parts.roundIds)];
  const teamIds = [...new Set(parts.teamIds)];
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
  return true;
}
