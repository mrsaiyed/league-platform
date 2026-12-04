// A sponsor's logo on the real database (step 2.323, 0065, S-328, T-971): kept beside the
// sponsor, one per sponsor, read with it by League settings and the public site, never
// taken for the league's own logo, and gone with the sponsor; in an archived season too.
import type { PGlite } from '@electric-sql/pglite';
import * as core from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  findLogo,
  findLogoFile,
  listLogos,
  listSeasonSponsors,
  listSponsors,
} from '../queries/index.ts';
import { freshSchema, newLeague, newSeason, newTeam } from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { contentStore } from './content-store.ts';
import { divisionsStore } from './divisions-store.ts';
import { madeUpPng } from './logo-png.test-helper.ts';
import { logosStore } from './logos-store.ts';
import { teamsStore } from './teams-store.ts';
import { leaguesStore } from './leagues-store.ts';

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
    teams: teamsStore(scope),
    leagues: leaguesStore(scope),
    divisions: divisionsStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  })),
  events: [],
  log: () => {},
  now: () => 0,
});

async function sponsorWorld(status: 'active' | 'completed' = 'active') {
  const league = await newLeague(pglite);
  const L = league.leagueId;
  const owner = { leagueId: L, accountId: league.ownerId, requestId: 'r-1' };
  const deps = depsOf();
  const seasonId = await newSeason(pglite, L, league.defaultProgramId, { isCurrent: true });
  const add = async (name: string) => {
    const made = await core.addSponsor(
      owner,
      { seasonId, divisionId: null, tier: 'Gold', name, link: null },
      deps,
    );
    if (!made.ok) throw new Error('an add was refused');
    return made.value.sponsorId;
  };
  const first = await add('Made-up Bank');
  const second = await add('Made-up Bakery');
  await pglite.query(`update seasons set status = $2 where id = $1`, [seasonId, status]);
  const inLeague = <T>(work: (scope: LeagueScope) => Promise<T>) =>
    withTransaction(db, { leagueId: L }, work);
  const logoIds = async () =>
    (await inLeague((scope) => listSeasonSponsors(scope, seasonId))).map((s) => s.logoId);
  return { league, L, owner, deps, seasonId, first, second, inLeague, logoIds };
}

describe('a sponsor’s logo (step 2.323, 0065)', () => {
  it('is kept beside the sponsor, replaced by a second, read with it and served by its id', async () => {
    const w = await sponsorWorld();
    const one = await core.setSponsorLogo(
      w.owner,
      { sponsorId: w.first, png: madeUpPng(8, 8) },
      w.deps,
    );
    const two = await core.setSponsorLogo(
      w.owner,
      { sponsorId: w.first, png: madeUpPng(64, 32) },
      w.deps,
    );
    if (!one.ok || !two.ok) throw new Error('a logo was refused');
    expect(two.value.logoId).not.toBe(one.value.logoId);
    expect(await w.logoIds()).toEqual([two.value.logoId, null]);
    const settings = await w.inLeague((scope) => listSponsors(scope, w.seasonId));
    expect(settings.map((s) => s.logoId)).toEqual([two.value.logoId, null]);
    expect(await w.inLeague((scope) => findLogoFile(scope, one.value.logoId))).toBeUndefined();
    expect(await w.inLeague((scope) => findLogoFile(scope, two.value.logoId))).toBeInstanceOf(
      Uint8Array,
    );
  });

  it('is never the league’s own logo, and the league’s logo leaves it alone', async () => {
    const w = await sponsorWorld();
    await core.setSponsorLogo(w.owner, { sponsorId: w.first, png: madeUpPng(8, 8) }, w.deps);
    expect(await w.inLeague((scope) => findLogo(scope, null))).toBeUndefined();
    expect(await w.inLeague((scope) => listLogos(scope))).toEqual([]);
    const crest = await core.setLeagueLogo(w.owner, { png: madeUpPng(16, 16) }, w.deps);
    expect(crest.ok).toBe(true);
    expect(await core.removeLeagueLogo(w.owner, {}, w.deps)).toEqual({
      ok: true,
      value: { removed: true },
    });
    expect((await w.logoIds())[0]).not.toBeNull();
  });

  it('is removed by its command and with its sponsor, and a deleted sponsor takes it along', async () => {
    const w = await sponsorWorld();
    await core.setSponsorLogo(w.owner, { sponsorId: w.first, png: madeUpPng(8, 8) }, w.deps);
    await core.setSponsorLogo(w.owner, { sponsorId: w.second, png: madeUpPng(8, 8) }, w.deps);
    expect(await core.removeSponsorLogo(w.owner, { sponsorId: w.first }, w.deps)).toEqual({
      ok: true,
      value: { removed: true },
    });
    expect(await w.logoIds()).toEqual([null, expect.any(String)]);
    const kept = await core.setSponsorLogo(
      w.owner,
      { sponsorId: w.first, png: madeUpPng(8, 8) },
      w.deps,
    );
    const keptId = kept.ok ? kept.value.logoId : '';
    const removed = await core.removeSponsor(w.owner, { sponsorId: w.first, version: 1 }, w.deps);
    expect(removed.ok).toBe(true);
    const left = await pglite.query<{ sponsor_id: string }>(
      'select sponsor_id from logos where league_id = $1',
      [w.L],
    );
    expect(left.rows.map((r) => r.sponsor_id)).toEqual([w.second]);
    // A removed sponsor's logo is no longer served from the league's logo address.
    expect(await w.inLeague((scope) => findLogoFile(scope, keptId))).toBeUndefined();
    // The one place a sponsor row itself goes, a deleted league's purge: the key cascades.
    await pglite.query('delete from sponsors where id = $1', [w.second]);
    const none = await pglite.query('select id from logos where league_id = $1', [w.L]);
    expect(none.rows).toEqual([]);
  });

  it('is one per sponsor and belongs to one thing only', async () => {
    const w = await sponsorWorld();
    const teamId = await newTeam(pglite, w.L, w.seasonId);
    const png = Buffer.from(madeUpPng(8, 8));
    const insert = (team: string | null, sponsor: string | null) =>
      pglite.query(
        `insert into logos (league_id, team_id, sponsor_id, png, width, height)
         values ($1, $2, $3, $4, 8, 8)`,
        [w.L, team, sponsor, png],
      );
    await expect(insert(teamId, w.first)).rejects.toThrow(/logos_one_owner/);
    await insert(null, w.first);
    await expect(insert(null, w.first)).rejects.toThrow(/logos_one_per_sponsor/);
    // The league's own logo is still one, beside any number of sponsors'.
    await insert(null, w.second);
    await insert(null, null);
    await expect(insert(null, null)).rejects.toThrow(/logos_one_for_the_league/);
    // A logo of one league can never name another league's sponsor (the key is composite).
    const other = await sponsorWorld();
    await expect(insert(null, other.first)).rejects.toThrow(/logos_sponsor/);
  });

  it('is set and removed in an archived season, as the sponsor commands are', async () => {
    const w = await sponsorWorld('completed');
    const set = await core.setSponsorLogo(
      w.owner,
      { sponsorId: w.first, png: madeUpPng(8, 8) },
      w.deps,
    );
    expect(set.ok).toBe(true);
    expect((await w.logoIds())[0]).toBe(set.ok ? set.value.logoId : '');
    expect(await core.removeSponsorLogo(w.owner, { sponsorId: w.first }, w.deps)).toEqual({
      ok: true,
      value: { removed: true },
    });
  });
});
