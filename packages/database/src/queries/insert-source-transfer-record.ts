// Keeps a source transfer's record (step 2.288, T-941) in the scope's league: an import of
// kind `source-transfer`, applied when made, no season; its report is what did not come
// across (names and links only, T-86). Its id.
import { sql } from 'kysely';
import type { NewSourceTransferRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function insertSourceTransferRecord(
  scope: LeagueScope,
  value: NewSourceTransferRecord,
): Promise<string> {
  const inserted = await sql<{ id: string }>`
    insert into imports (league_id, season_id, kind, status, account_id, file_name, report, applied_at)
    values (${scope.leagueId}::uuid, null, 'source-transfer', 'applied', ${value.accountId}::uuid,
      ${value.fileName}::text, ${JSON.stringify(value.record)}::jsonb, now())
    returning id`.execute(transactionOf(scope));
  const row = inserted.rows[0];
  if (row === undefined) throw new Error('The source transfer record was not kept.');
  return row.id;
}
