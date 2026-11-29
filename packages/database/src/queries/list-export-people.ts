// The scope's league's people for its export (step 2.132), with what the admin's people
// screens show of them: their contact email, birth date and whether they are a child, as an
// owner or admin holds people.read_sensitive (R-16, S-142). Nothing more: no account, no
// guardian, no earlier name. Not in the bin, not merged into another; by last name.
import type { ExportRowOf } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listExportPeople(scope: LeagueScope): Promise<ExportRowOf<'people'>[]> {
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
      'is_minor',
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
    child: r.is_minor,
  }));
}
