// listSeasonAwards (step 2.282, fix 1): each person given an award comes with every roster
// place they hold in that season and its team's roster and statistics settings, so a name
// on a staff-only team (S-259) is never shown on the awards page; a place in another season
// does not count.
import type { PGlite } from '@electric-sql/pglite';
import { defaultNamePolicy, publicSeasonAwards } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newLeague,
  newPerson,
  newRosterEntry,
  newSeason,
  newTeam,
  one,
} from '../schema/schema.test-helper.ts';
import { listSeasonAwards } from './list-season-awards.ts';

let pglite: PGlite;
let db: DatabaseHandle;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

describe('listSeasonAwards (fix 1)', () => {
  it("reads each winner's roster places of the season, so a staff-only team's person is not named", async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const seasonId = await newSeason(pglite, L, league.defaultProgramId);
    const earlier = await newSeason(pglite, L, league.defaultProgramId);
    await pglite.query(`update seasons set status = 'active' where id in ($1, $2)`, [
      seasonId,
      earlier,
    ]);
    const shownTeam = await newTeam(pglite, L, seasonId, { name: 'Owls' });
    const staffTeam = await newTeam(pglite, L, seasonId, { name: 'Hawks' });
    const earlierTeam = await newTeam(pglite, L, earlier, { name: 'Lions' });
    await pglite.query(`update teams set roster_visibility = 'staff' where id = $1`, [staffTeam]);
    const open = await newPerson(pglite, L, { firstName: 'Amina', lastName: 'Shown' });
    const hidden = await newPerson(pglite, L, { firstName: 'Bilal', lastName: 'Kept' });
    const elsewhere = await newPerson(pglite, L, { firstName: 'Dana', lastName: 'Before' });
    await newRosterEntry(pglite, L, shownTeam, open);
    await newRosterEntry(pglite, L, shownTeam, hidden);
    await newRosterEntry(pglite, L, staffTeam, hidden);
    await newRosterEntry(pglite, L, earlierTeam, elsewhere);
    const type = await one<{ id: string }>(
      pglite,
      `insert into award_types (league_id, name) values ($1, 'MVP') returning id`,
      [L],
    );
    for (const [sort, person] of [open, hidden, elsewhere].entries()) {
      await pglite.query(
        `insert into awards (league_id, season_id, award_type_id, person_id, sort_order)
         values ($1, $2, $3, $4, $5)`,
        [L, seasonId, type.id, person, sort],
      );
    }
    const rows = await withTransaction(db, { leagueId: L }, (scope) =>
      listSeasonAwards(scope, seasonId),
    );
    expect(rows.map((row) => row.places.map((place) => place.rosterVisibility).sort())).toEqual([
      ['shown'],
      ['shown', 'staff'],
      [],
    ]);
    const weeks = publicSeasonAwards(rows, {
      leagueId: L,
      audience: 'adult',
      policy: { ...defaultNamePolicy, names: 'full_name' },
    });
    expect(weeks[0]?.awards[0]?.winners).toEqual([
      { kind: 'person', text: 'Amina Shown' },
      { kind: 'not-shown' },
      { kind: 'not-shown' },
    ]);
    expect(JSON.stringify(weeks)).not.toMatch(/Bilal|Dana/);
  });
});
