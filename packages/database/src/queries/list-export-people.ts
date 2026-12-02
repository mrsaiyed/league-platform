// The scope's league's people for its export (step 2.132), with what the admin's people
// screens show of them: their contact email, birth date and whether they count as a child
// (R-28, by the same rule as those screens), as an
// owner or admin holds people.read_sensitive (R-16, S-142). Nothing more: no account, no
// guardian, no earlier name. Not in the bin, not merged into another; by last name.
import type { ExportRowOf } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { isMinorSql } from './minor-by-age-sql.ts';

export async function listExportPeople(scope: LeagueScope): Promise<ExportRowOf<'people'>[]> {
  // Bounded: an export is the whole league by design (the admin's own copy), built in the worker, never while a person waits.
  const rows = await transactionOf(scope)
    .selectFrom('people')
    .select([
      'id',
      'first_name',
      'last_name',
      'public_name',
      'visibility',
      'contact_email',
      'birth_date',
      // R-28 as the admin's people screens show it (list-people-for-display.ts): a birth
      // date under 18, the tick, or a walk-up of unknown age; never the raw tick (S-142).
      isMinorSql().as('child'),
    ])
    .where('league_id', '=', scope.leagueId)
    .where('deleted_at', 'is', null)
    .where('merged_into_id', 'is', null)
    .orderBy(sql`lower(last_name)`)
    .orderBy(sql`lower(first_name)`)
    .orderBy('id')
    .execute();
  return rows.map((r) => ({
    person_id: r.id,
    first_name: r.first_name,
    last_name: r.last_name,
    public_name: r.public_name,
    shown_as: r.visibility,
    contact_email: r.contact_email,
    birth_date: r.birth_date,
    child: r.child,
  }));
}
