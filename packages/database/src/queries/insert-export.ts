// Starts an export in `preparing` in the scope's league for the account that asked, once
// per request key (T-555): the same key again finds the export it made and makes no other.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function insertExport(
  scope: LeagueScope,
  value: { readonly accountId: string; readonly requestKey: string },
): Promise<{ id: string; version: number; made: boolean }> {
  const tx = transactionOf(scope);
  const inserted = await sql<{ id: string; version: number }>`
    insert into exports (league_id, account_id, request_key)
    values (${scope.leagueId}, ${value.accountId}::uuid, ${value.requestKey})
    on conflict (league_id, request_key) do nothing
    returning id, version`.execute(tx);
  const made = inserted.rows[0];
  if (made !== undefined) return { id: made.id, version: made.version, made: true };
  const found = await tx
    .selectFrom('exports')
    .select(['id', 'version'])
    .where('league_id', '=', scope.leagueId)
    .where('request_key', '=', value.requestKey)
    .executeTakeFirstOrThrow();
  return { id: found.id, version: found.version, made: false };
}
