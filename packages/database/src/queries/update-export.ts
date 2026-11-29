// Saves an export's change in the scope's league, only if it is still at `version` (T-46):
// ready with its file, failed, or expired (its file removed). The new version, or undefined.
import type { ExportChange } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function updateExport(
  scope: LeagueScope,
  exportId: string,
  change: ExportChange,
  version: number,
): Promise<number | undefined> {
  const set =
    change.status === 'ready'
      ? {
          status: change.status,
          file_name: change.fileName,
          file: Buffer.from(change.file),
          ready_at: change.readyAt,
          expires_at: change.expiresAt,
          failure: null,
        }
      : change.status === 'failed'
        ? { status: change.status, file_name: null, file: null, failure: change.failure }
        : { status: change.status, file_name: null, file: null, failure: null };
  const row = await transactionOf(scope)
    .updateTable('exports')
    .set({ ...set, version: version + 1 })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', exportId)
    .where('version', '=', version)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
