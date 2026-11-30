// The scope's league's exports, without their files, newest first (step 2.132): the settings
// Export page shows the signed-in person theirs (core's exports.list_mine picks them out). An
// export lives 24 hours (T-558), so a league has few; the newest 50 are the most read.
import type { ExportRecord, ExportStatus } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export const mostExportsListed = 50;

export async function listExports(scope: LeagueScope): Promise<ExportRecord[]> {
  const rows = await transactionOf(scope)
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
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc')
    .limit(mostExportsListed)
    .execute();
  return rows.map((row) => ({
    id: row.id,
    accountId: row.account_id,
    status: row.status as ExportStatus,
    fileName: row.file_name,
    failure: row.failure === 'too-large' ? 'too-large' : null,
    readyAt: row.ready_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    version: row.version,
  }));
}
