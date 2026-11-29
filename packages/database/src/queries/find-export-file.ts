// A ready export's file in the scope's league, with who asked for it and until when it may
// be collected, or undefined. Whether this person may have it is the caller's check (T-86).
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findExportFile(
  scope: LeagueScope,
  exportId: string,
): Promise<{ accountId: string; fileName: string; file: Uint8Array; expiresAt: Date } | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('exports')
    .select(['account_id', 'file_name', 'file', 'expires_at'])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', exportId)
    .where('status', '=', 'ready')
    .executeTakeFirst();
  if (row === undefined || row.file === null || row.file_name === null || row.expires_at === null)
    return undefined;
  return {
    accountId: row.account_id,
    fileName: row.file_name,
    file: new Uint8Array(row.file),
    expiresAt: row.expires_at,
  };
}
