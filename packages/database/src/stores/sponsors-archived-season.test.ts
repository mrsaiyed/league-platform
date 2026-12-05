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
import { listSponsoredSeasons } from '../queries/list-sponsored-seasons.ts';
import { freshSchema, newDivision, newLeague, newSeason } from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { contentStore } from './content-store.ts';
import { logosStore } from './logos-store.ts';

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

const depsOf = () => ({
  transaction: commandTransaction(db, (scope) => ({
    jobs: { enqueue: async () => {} },
    content: contentStore(scope),
    logos: logosStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  })),
  events: [],
  log: () => {},
  now: () => 0,
});

describe('sponsor commands in an archived season (step 2.283, T-935)', () => {
  it("adds, renames, moves and removes a completed season's sponsors", async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const owner = { leagueId: L, accountId: league.ownerId, requestId: 'r-1' };
    const deps = depsOf();
    const seasonId = await newSeason(pglite, L, league.defaultProgramId, { isCurrent: true });
    await pglite.query(`update seasons set status = 'completed' where id = $1`, [seasonId]);
    const archived = await pglite.query<{ status: string }>(
      'select status from seasons where id = $1',
      [seasonId],
    );
    expect(archived.rows[0]?.status).toBe('completed');

    const add = (name: string) =>
      core.addSponsor(owner, { seasonId, divisionId: null, tier: 'Gold', name, link: null }, deps);
    const first = await add('Made-up Bank');
    const second = await add('Made-up Bakery');
    if (!first.ok || !second.ok) throw new Error('an add was refused');
    const firstId = first.value.sponsorId;
    const renamed = await core.updateSponsor(
      owner,
      {
        sponsorId: firstId,
        divisionId: null,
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

  it('lists a past season that has sponsors, so its wrong sponsor is mended (fix 1)', async () => {
    const league = await newLeague(pglite);
    const L = league.leagueId;
    const owner = { leagueId: L, accountId: league.ownerId, requestId: 'r-2' };
    const deps = depsOf();
    const past = await newSeason(pglite, L, league.defaultProgramId, { isCurrent: false });
    const empty = await newSeason(pglite, L, league.defaultProgramId, { isCurrent: false });
    await pglite.query(`update seasons set status = 'completed' where id = $1`, [past]);
    const added = await core.addSponsor(
      owner,
      { seasonId: past, divisionId: null, tier: 'Gold', name: 'Made-up Wrong', link: null },
      deps,
    );
    if (!added.ok) throw new Error('the add was refused');
    const listed = () => withTransaction(db, { leagueId: L }, (s) => listSponsoredSeasons(s));
    expect(await listed()).toEqual([past]);
    expect(await listed()).not.toContain(empty);
    const renamed = await core.updateSponsor(
      owner,
      {
        sponsorId: added.value.sponsorId,
        divisionId: null,
        tier: 'Gold',
        name: 'Made-up Right',
        link: null,
        version: 1,
      },
      deps,
    );
    expect(renamed.ok).toBe(true);
    const removed = await core.removeSponsor(
      owner,
      { sponsorId: added.value.sponsorId, version: 2 },
      deps,
    );
    expect(removed.ok).toBe(true);
    expect(await listed()).toEqual([]);
  });

  it("puts a sponsor on its season's division only, never another league's (fix 1)", async () => {
    const league = await newLeague(pglite);
    const other = await newLeague(pglite);
    const L = league.leagueId;
    const owner = { leagueId: L, accountId: league.ownerId, requestId: 'r-3' };
    const deps = depsOf();
    const seasonId = await newSeason(pglite, L, league.defaultProgramId, { isCurrent: true });
    const otherSeason = await newSeason(pglite, L, league.defaultProgramId, { isCurrent: false });
    await pglite.query(`update seasons set status = 'completed' where id = $1`, [seasonId]);
    const north = await newDivision(pglite, L, seasonId, { name: 'North' });
    const binned = await newDivision(pglite, L, seasonId, { name: 'Old' });
    await pglite.query('update divisions set deleted_at = now() where id = $1', [binned]);
    const ofOtherSeason = await newDivision(pglite, L, otherSeason, { name: 'South' });
    const bSeason = await newSeason(pglite, other.leagueId, other.defaultProgramId, {
      isCurrent: true,
    });
    const ofB = await newDivision(pglite, other.leagueId, bSeason, { name: 'North' });
    const add = (divisionId: string | null) =>
      core.addSponsor(
        owner,
        { seasonId, divisionId, tier: 'Gold', name: 'Made-up Deli', link: null },
        deps,
      );
    for (const refused of [ofB, ofOtherSeason, binned]) {
      expect(await add(refused)).toEqual({ ok: false, error: { code: 'division-not-found' } });
    }
    const made = await add(null);
    if (!made.ok) throw new Error('the add was refused');
    const change = (divisionId: string | null, version: number) =>
      core.updateSponsor(
        owner,
        {
          sponsorId: made.value.sponsorId,
          divisionId,
          tier: 'Gold',
          name: 'Made-up Deli',
          link: null,
          version,
        },
        deps,
      );
    expect(await change(ofB, 1)).toEqual({ ok: false, error: { code: 'division-not-found' } });
    expect((await change(north, 1)).ok).toBe(true);
    const read = () =>
      withTransaction(db, { leagueId: L }, (scope) => listSeasonSponsors(scope, seasonId));
    expect((await read()).map((s) => s.divisionName)).toEqual(['North']);
    expect((await change(null, 2)).ok).toBe(true);
    expect((await read()).map((s) => s.divisionName)).toEqual([null]);
  });
});
