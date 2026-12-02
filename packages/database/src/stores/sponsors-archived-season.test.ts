// The sponsor commands in an archived (completed) season, on the real database (step 2.283,
// T-935, O-12): a season's sponsor list changes no result, so an owner adds, renames, moves
// and removes a finished season's sponsors, and the public read lists them as changed.
import type { PGlite } from '@electric-sql/pglite';
import * as core from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { listSeasonSponsors } from '../queries/list-season-sponsors.ts';
import { freshSchema, newLeague, newSeason } from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { contentStore } from './content-store.ts';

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

describe('sponsor commands in an archived season (step 2.283, T-935)', () => {
  it("adds, renames, moves and removes a completed season's sponsors", async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const owner = { leagueId: L, accountId: league.ownerId, requestId: 'r-1' };
    const deps = {
      transaction: commandTransaction(db, (scope) => ({
        jobs: { enqueue: async () => {} },
        content: contentStore(scope),
        access: accessStore(scope),
        activity: activityLogStore(scope),
      })),
      events: [],
      log: () => {},
      now: () => 0,
    };
    const seasonId = await newSeason(pglite, L, league.defaultProgramId, { isCurrent: true });
    await pglite.query(`update seasons set status = 'completed' where id = $1`, [seasonId]);
    const archived = await pglite.query<{ status: string }>(
      'select status from seasons where id = $1',
      [seasonId],
    );
    expect(archived.rows[0]?.status).toBe('completed');

    const add = (name: string) =>
      core.addSponsor(owner, { seasonId, tier: 'Gold', name, link: null }, deps);
    const first = await add('Made-up Bank');
    const second = await add('Made-up Bakery');
    if (!first.ok || !second.ok) throw new Error('an add was refused');
    const firstId = first.value.sponsorId;
    const renamed = await core.updateSponsor(
      owner,
      {
        sponsorId: firstId,
        tier: 'Title',
        name: 'Made-up Savings Bank',
        link: 'https://example.invalid/',
        version: 1,
      },
      deps,
    );
    expect(renamed.ok).toBe(true);
    const moved = await core.moveSponsor(
      owner,
      { sponsorId: second.value.sponsorId, direction: 'up', version: 1 },
      deps,
    );
    expect(moved).toEqual({ ok: true, value: { moved: true } });
    const read = () =>
      withTransaction(db, { leagueId: L }, (scope) => listSeasonSponsors(scope, seasonId));
    expect((await read()).map((s) => s.name)).toEqual(['Made-up Bakery', 'Made-up Savings Bank']);
    // The move gave the pair new versions: a rename read before it is refused.
    const stale = await core.removeSponsor(owner, { sponsorId: firstId, version: 2 }, deps);
    expect(stale).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    const removed = await core.removeSponsor(owner, { sponsorId: firstId, version: 3 }, deps);
    expect(removed.ok).toBe(true);
    expect((await read()).map((s) => s.name)).toEqual(['Made-up Bakery']);
  });
});
