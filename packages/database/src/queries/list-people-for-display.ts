// What the one name function (T-81) needs about some people, and nothing more: their
// names, whether they are a child and their own request. Never a birth date, contact
// field, address or account (R-16): whether they are a child is worked out in SQL from
// the birth date and the tick (R-28, minor-by-age-sql.ts), so the
// date never leaves the database. People in the bin are not read.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import {
  isMinorSql,
  minorOfRecordedAndWalkUp,
  recordedOnly,
  walkUpOfUnknownAgeSql,
} from './minor-by-age-sql.ts';

export type PersonForDisplayRow = {
  id: string;
  firstName: string;
  lastName: string;
  isMinor: boolean | null;
  /** Present, and true, only for a walk-up of unknown age (S-136). */
  walkUp?: true;
  visibility: string;
};

export async function listPeopleForDisplay(
  scope: LeagueScope,
  personIds: readonly string[],
): Promise<PersonForDisplayRow[]> {
  if (personIds.length === 0) return [];
  // Bounded: the people named by id, which the caller already holds.
  const rows = await transactionOf(scope)
    .selectFrom('people')
    .select([
      'id',
      'first_name',
      'last_name',
      // The table's event check once per row: isMinorSql()'s answer is put together below.
      isMinorSql({ addedAtTable: recordedOnly }).as('recorded_minor'),
      walkUpOfUnknownAgeSql().as('walk_up'),
      'visibility',
    ])
    .where('league_id', '=', scope.leagueId)
    .where('id', 'in', [...personIds])
    .where('deleted_at', 'is', null)
    .orderBy('id')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    isMinor: minorOfRecordedAndWalkUp(row.recorded_minor, row.walk_up),
    ...(row.walk_up === true ? { walkUp: true as const } : {}),
    visibility: row.visibility,
  }));
}
