// Erases the rows of the scope's league's people-import previews not applied (step 2.75 fix
// 1): a preview keeps the file's names and birth dates only while it waits to be applied.
// `older-than-lifetime`: those read more than peoplePreviewHours ago, by the database's own
// clock (each read, apply and the nightly bin job ask). `all`: every one, when a person is
// erased or the bin purges people, so no copy of a name outlives them. The import becomes
// failed, its report the counts only, marked expired; it is never applied from then on.
// An upload still `reading` holds the whole file too (fix 3): it is erased the same way, aged
// by its upload, so a waiting worker never keeps a name past the lifetime or an erasure.
// The number erased.
import { peoplePreviewHours } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function erasePeoplePreviews(
  scope: LeagueScope,
  which: 'older-than-lifetime' | 'all',
): Promise<number> {
  const old =
    which === 'all'
      ? sql`true`
      : sql`i.created_at < now() - make_interval(hours => ${peoplePreviewHours})`;
  // Bounded: one league's previews waiting to be read or applied, few at a time.
  const { rows } = await sql<{ id: string }>`
    update imports i
    set status = 'failed', version = i.version + 1,
      report = jsonb_build_object(
        'version', 1, 'people', true, 'fileProblem', null, 'rows', '[]'::jsonb,
        'problems', '[]'::jsonb, 'omittedProblems', 0, 'problemsNote', null,
        'warnings', '[]'::jsonb, 'rowsRead', coalesce(i.report -> 'rowsRead', '0'::jsonb),
        'columnsFound', '[]'::jsonb, 'expired', true)
    where i.league_id = ${scope.leagueId} and i.kind = 'people'
      and i.status in ('ready', 'reading')
      and ${old}
    returning i.id
  `.execute(transactionOf(scope));
  return rows.length;
}
