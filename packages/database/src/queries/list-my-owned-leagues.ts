// The leagues the account the transaction was opened for owns, as deleting that account
// sees them (step 2.133, O-11, S-150), through the narrow function
// public.my_owned_leagues (0041), which answers only for current_account_id(): those not
// deleted, which refuse the erasure, and those deleted whose 30 days the erasure would
// end. With no account set it answers nothing.
import { sql } from 'kysely';
import { transactionOf, type AppScope } from '../db/transaction-scope.ts';

export type OwnedLeagueRow = {
  readonly leagueId: string;
  readonly slug: string;
  readonly name: string;
  /** Deleted, its 30 days still running (S-150); else not deleted. */
  readonly deleted: boolean;
};

type Row = { league_id: string; slug: string; name: string; deleted: boolean };

export async function listMyOwnedLeagues(scope: AppScope): Promise<OwnedLeagueRow[]> {
  if (scope.accountId === null) return [];
  // Bounded: the leagues one signed-in account owns, a few.
  const { rows } = await sql<Row>`
    select league_id, slug, name, deleted from public.my_owned_leagues()
  `.execute(transactionOf(scope));
  return rows.map((row) => ({
    leagueId: row.league_id,
    slug: row.slug,
    name: row.name,
    deleted: row.deleted,
  }));
}
