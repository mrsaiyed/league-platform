// Whether an account was part of the scope's league, now that its owner has deleted it
// (step 2.133, O-10, T-619): its owner, or anyone with a role there not taken away. Only
// such a person is told the league was deleted; anyone else is told it is not found, as
// for a league that never was. A league that is not deleted answers false: this is never
// a way to read access to a league in use.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function heldDeletedLeague(scope: LeagueScope, accountId: string): Promise<boolean> {
  const { rows } = await sql<{ held: boolean }>`
    select exists (
      select 1 from leagues l
      where l.id = ${scope.leagueId} and l.deleted_at is not null
        and (
          l.owner_account_id = ${accountId}::uuid
          or exists (
            select 1 from role_grants g
            where g.league_id = ${scope.leagueId} and g.account_id = ${accountId}::uuid
              and g.revoked_at is null
          )
        )
    ) as held
  `.execute(transactionOf(scope));
  return rows[0]?.held === true;
}
