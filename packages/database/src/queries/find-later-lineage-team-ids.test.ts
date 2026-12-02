// findLaterLineageTeamIds (S-259, fix 4 of step 2.219): the lineage's teams whose season
// starts after the team's own, oldest first, the bin left out; nothing for a team of
// another league.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, newSeason, newTeam, one } from '../schema/schema.test-helper.ts';
import { findLaterLineageTeamIds } from './find-later-lineage-team-ids.ts';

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

describe('findLaterLineageTeamIds', () => {
  it("lists the lineage's later teams by season start, the bin and earlier teams left out", async () => {
    const league = await newLeague(pglite);
    const other = await newLeague(pglite);
    const L = league.leagueId;
    const season = async (startsOn: string | null) => {
      const id = await newSeason(pglite, L, league.defaultProgramId);
      await pglite.query('update seasons set starts_on = $2 where id = $1', [id, startsOn]);
      return id;
    };
    const current = await newTeam(pglite, L, await season('2026-09-01'));
    const { lineage_id: lineage } = await one<{ lineage_id: string }>(
      pglite,
      'select lineage_id from teams where id = $1',
      [current],
    );
    const inLineage = async (startsOn: string | null) =>
      newTeam(pglite, L, await season(startsOn), { lineageId: lineage });
    // Made out of order: the season's start decides; one with no start counts from the day
    // it was made (today, so after 2026-09-01 and before 2099).
    const farLater = await inLineage('2099-09-01');
    const earlier = await inLineage('2025-09-01');
    const undated = await inLineage(null);
    const binned = await inLineage('2098-09-01');
    await pglite.query('update teams set deleted_at = now() where id = $1', [binned]);
    const binnedSeasonTeam = await inLineage('2097-09-01');
    await pglite.query(
      'update seasons set deleted_at = now() where id = (select season_id from teams where id = $1)',
      [binnedSeasonTeam],
    );
    const later = (leagueId: string, team: string) =>
      withTransaction(db, { leagueId }, (scope) => findLaterLineageTeamIds(scope, team));

    expect(await later(L, current)).toEqual([undated, farLater]);
    expect(await later(L, earlier)).toEqual([current, undated, farLater]);
    expect(await later(L, farLater)).toEqual([]);
    expect(await later(other.leagueId, current)).toEqual([]);
  });
});
