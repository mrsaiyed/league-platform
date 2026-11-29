// One export of the scope's league, without its file, or undefined.
import type { ExportRecord, ExportStatus } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function findExport(
  scope: LeagueScope,
  exportId: string,
): Promise<ExportRecord | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('exports')
    .select([
      'id',
      'account_id',
      'status',
      'file_name',
      'failure',
      'ready_at',
      'expires_at',
      'created_at',
      'version',
    ])
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', exportId)
    .executeTakeFirst();
  if (row === undefined) return undefined;
  return {
    id: row.id,
    accountId: row.account_id,
    status: row.status as ExportStatus,
    fileName: row.file_name,
    failure: row.failure === 'too-large' ? 'too-large' : null,
    readyAt: row.ready_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    version: row.version,
  };
}
