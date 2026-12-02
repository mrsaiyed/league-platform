// Undoing a people-and-teams import (step 2.75): deletes exactly the people, teams and roster
// entries it made, in the scope's league, while every one is as the import made it: version
// 1, not in the bin or merged, still on the roster, and no schedule draft of the team's season
// naming the team. Each delete is its own check: it removes only rows of the league that are
// as made, and if it removes fewer than were named, everything is rolled back to a savepoint
// and read as changed. Anything else pointing at a row (another roster entry, a game, a stat
// line, an account) makes the delete fail its foreign key (none of them cascades): that is
// rolled back the same way, so the transaction stays usable.
import { sql } from 'kysely';
import type { CreatedPeople } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function removeImportedPeople(
  scope: LeagueScope,
  created: CreatedPeople,
): Promise<'removed' | 'changed'> {
  const trx = transactionOf(scope);
  const league = scope.leagueId;
  const people = created.personIds;
  const teams = created.teamIds;
  const entries = created.entryIds;
  await sql`savepoint people_import_undo`.execute(trx);
  try {
    const removedEntries = await sql`delete from roster_entries
      where league_id = ${league} and id = any(${entries}::uuid[])
        and version = 1 and left_on is null
      returning id`.execute(trx);
    // A draft names a team in its changes' text, with no foreign key: a team a draft of its
    // season names is not removed (a draft holds only its own season's teams).
    const removedTeams = await sql`delete from teams t
      where t.league_id = ${league} and t.id = any(${teams}::uuid[])
        and t.version = 1 and t.deleted_at is null
        and not exists (select 1 from schedule_drafts d
          where d.season_id = t.season_id and position(t.id::text in d.changes::text) > 0)
      returning t.id`.execute(trx);
    const removedPeople = await sql`delete from people
      where league_id = ${league} and id = any(${people}::uuid[])
        and version = 1 and deleted_at is null and merged_into_id is null
      returning id`.execute(trx);
    if (
      removedEntries.rows.length !== new Set(entries).size ||
      removedTeams.rows.length !== new Set(teams).size ||
      removedPeople.rows.length !== new Set(people).size
    ) {
      await sql`rollback to savepoint people_import_undo`.execute(trx);
      return 'changed';
    }
  } catch {
    await sql`rollback to savepoint people_import_undo`.execute(trx);
    return 'changed';
  }
  await sql`release savepoint people_import_undo`.execute(trx);
  return 'removed';
}
