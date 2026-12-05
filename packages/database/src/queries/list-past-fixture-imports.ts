// The season's applied fixtures imports, undone or not, newest applied first (step 2.166),
// without their reports: the list of past imports needs only what each added and when.
import { pastImportLimit, type ImportStatus, type PastImportRecord } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

const iso = (value: Date | null) => (value === null ? null : value.toISOString());

export async function listPastFixtureImports(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly PastImportRecord[]> {
  const rows = await transactionOf(scope)
    .selectFrom('imports')
    .select(['id', 'status', 'file_name', 'created', 'applied_at', 'undone_at', 'version'])
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .where('kind', '=', 'fixtures')
    .where('status', 'in', ['applied', 'undone'])
    .orderBy('applied_at', 'desc')
    .orderBy('id')
    .limit(pastImportLimit)
    .execute();
  return rows.map((row) => ({
    id: row.id,
    status: row.status as ImportStatus,
    fileName: row.file_name,
    created: row.created,
    appliedAt: iso(row.applied_at),
    undoneAt: iso(row.undone_at),
    version: row.version,
  }));
}
