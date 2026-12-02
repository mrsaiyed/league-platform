// Undoing a people-and-teams import (step 2.75): deletes exactly the people, teams and roster
// entries it made, in the scope's league, while every one is as the import made it: version
// 1, not in the bin or merged, still on the roster, nobody else on the teams' rosters or the
// people's other rosters, and no game or schedule draft naming the teams. Anything else
// pointing at a row (a stat line, an account) makes the delete fail its foreign key: that is
// rolled back to a savepoint and read as changed, so the transaction stays usable.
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
  // Bounded: counts and existence checks of the named rows only.
  const checked = await sql<{ as_made: boolean }>`
    select
      (select count(*) from roster_entries e
        where e.league_id = ${league} and e.id = any(${entries}::uuid[])
          and e.version = 1 and e.left_on is null) = ${entries.length}
      and (select count(*) from people p
        where p.league_id = ${league} and p.id = any(${people}::uuid[])
          and p.version = 1 and p.deleted_at is null and p.merged_into_id is null) = ${people.length}
      and (select count(*) from teams t
        where t.league_id = ${league} and t.id = any(${teams}::uuid[])
          and t.version = 1 and t.deleted_at is null) = ${teams.length}
      and not exists (select 1 from roster_entries e
        where e.league_id = ${league} and not (e.id = any(${entries}::uuid[]))
          and (e.person_id = any(${people}::uuid[]) or e.team_id = any(${teams}::uuid[])))
      and not exists (select 1 from games g
        where g.league_id = ${league}
          and (g.home_team_id = any(${teams}::uuid[]) or g.away_team_id = any(${teams}::uuid[])))
      and not exists (select 1 from schedule_drafts d, unnest(${teams}::text[]) as team(id)
        where d.league_id = ${league} and position(team.id in d.changes::text) > 0)
      as as_made`.execute(trx);
  if (checked.rows[0]?.as_made !== true) return 'changed';
  await sql`savepoint people_import_undo`.execute(trx);
  try {
    await sql`delete from roster_entries
      where league_id = ${league} and id = any(${entries}::uuid[])`.execute(trx);
    await sql`delete from teams
      where league_id = ${league} and id = any(${teams}::uuid[])`.execute(trx);
    await sql`delete from people
      where league_id = ${league} and id = any(${people}::uuid[])`.execute(trx);
  } catch {
    await sql`rollback to savepoint people_import_undo`.execute(trx);
    return 'changed';
  }
  await sql`release savepoint people_import_undo`.execute(trx);
  return 'removed';
}
