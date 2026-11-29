// Step 2.91 against the real database: a standings adjustment taken off goes to the bin,
// the bin lists it (a pair once), "Bring it back" restores it and works the season's
// standings out again, and the nightly purge removes it once 30 days have passed. League
// B's adjustment in the bin is never listed, restored or purged by league A.
import type { PGlite } from '@electric-sql/pglite';
import {
  addAdjustment,
  emptyBin,
  listBinPart,
  overturnResult,
  removeAdjustment,
  restoreAdjustment,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { binStore } from './bin-store.ts';
import { gamesStore } from './games-store.ts';
import { jobsStore } from './jobs-store.ts';
import { scoringSessionsStore } from './scoring-sessions-store.ts';
import { standingsStore } from './standings-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deps: {
  transaction: ReturnType<typeof commandTransaction<never>>;
  events: [];
  log: () => void;
  now: () => number;
};
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  deps = {
    transaction: commandTransaction(db, (scope) => ({
      jobs: jobsStore(scope),
      bin: binStore(scope),
      standings: standingsStore(scope),
      games: gamesStore(scope),
      scoringSessions: scoringSessionsStore(scope),
      access: accessStore(scope),
      activity: activityLogStore(scope),
    })) as never,
    events: [],
    log: () => {},
    now: () => 0,
  };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

let teamNumber = 0;
async function league() {
  const made = await newLeague(pglite);
  const seasonId = await newSeason(pglite, made.leagueId, made.defaultProgramId);
  const team = async () => {
    teamNumber++;
    const row = await one<{ id: string }>(
      pglite,
      `insert into teams (league_id, season_id, name, slug, stats_visibility)
       values ($1, $2, $3, $4, 'staff') returning id`,
      [made.leagueId, seasonId, `Team ${teamNumber}`, `team-${teamNumber}`],
    );
    return row.id;
  };
  const owner = { leagueId: made.leagueId, accountId: made.ownerId, requestId: 'r-1' };
  return { ...made, seasonId, team, owner };
}

const winsOf = async (teamId: string) =>
  (
    await pglite.query<{ wins: number }>('select wins from standings_rows where team_id = $1', [
      teamId,
    ])
  ).rows[0]?.wins;
const binnedAt = async (id: string) =>
  (
    await pglite.query<{ deleted_at: Date | null }>(
      'select deleted_at from standings_adjustments where id = $1',
      [id],
    )
  ).rows[0]?.deleted_at ?? null;

async function binnedAdjustment(l: Awaited<ReturnType<typeof league>>, teamId: string) {
  const added = await addAdjustment(
    l.owner,
    { seasonId: l.seasonId, teamId, wins: 1, reason: 'Won by ruling' },
    deps,
  );
  if (!added.ok) throw new Error(added.error.code);
  const { adjustmentId } = added.value;
  const removed = await removeAdjustment(l.owner, { seasonId: l.seasonId, adjustmentId }, deps);
  if (!removed.ok) throw new Error(removed.error.code);
  return adjustmentId;
}

describe('a standings adjustment in the bin (step 2.91)', () => {
  it('is listed, comes back with the standings worked out again, and only its own league’s', async () => {
    const a = await league();
    const b = await league();
    const teamA = await a.team();
    await a.team();
    const teamB = await b.team();
    await b.team();
    const adjustmentA = await binnedAdjustment(a, teamA);
    const adjustmentB = await binnedAdjustment(b, teamB);
    expect(await winsOf(teamA)).toBe(0);

    const listed = await listBinPart(a.owner, {}, deps);
    if (!listed.ok) throw new Error('not listed');
    const items = listed.value.items.filter((i) => i.kind === 'adjustment');
    expect(items).toEqual([
      expect.objectContaining({
        id: adjustmentA,
        seasonId: a.seasonId,
        secondName: null,
        kept: false,
        details: expect.objectContaining({
          change: { wins: 1, losses: 0, ties: 0, points: 0 },
          reason: 'Won by ruling',
        }),
      }),
    ]);
    expect(items[0]?.removedForGoodAt).not.toBeNull();

    // League A cannot reach league B's adjustment, by id or otherwise.
    expect(await restoreAdjustment(a.owner, { adjustmentId: adjustmentB }, deps)).toMatchObject({
      ok: false,
    });
    expect(await restoreAdjustment(a.owner, { adjustmentId: adjustmentA }, deps)).toEqual({
      ok: true,
      value: { seasonId: a.seasonId, adjustmentIds: [adjustmentA] },
    });
    expect(await winsOf(teamA)).toBe(1);
    expect(await binnedAt(adjustmentA)).toBeNull();
    expect(await binnedAt(adjustmentB)).not.toBeNull();
    expect(await winsOf(teamB)).toBe(0);
    const after = await listBinPart(a.owner, {}, deps);
    expect(after.ok && after.value.items.some((i) => i.kind === 'adjustment')).toBe(false);
  });

  it('lists an overturn once and brings both halves back together', async () => {
    const l = await league();
    const home = await l.team();
    const away = await l.team();
    const stage = await one<{ id: string }>(
      pglite,
      `insert into stages (league_id, season_id, type, name) values ($1, $2, 'regular', 'Regular') returning id`,
      [l.leagueId, l.seasonId],
    );
    const game = await one<{ id: string }>(
      pglite,
      `insert into games (league_id, season_id, stage_id, home_team_id, away_team_id, status,
         capture_mode, home_score, away_score, finalized_at, format)
       values ($1, $2, $3, $4, $5, 'final', 'final', 60, 50, now(), '{"version": 1, "periods": 2}')
       returning id`,
      [l.leagueId, l.seasonId, stage.id, home, away],
    );
    const input = { seasonId: l.seasonId, gameId: game.id, reason: 'Ineligible player' };
    const overturned = await overturnResult(l.owner, input, deps);
    if (!overturned.ok) throw new Error(overturned.error.code);
    const [first, second] = overturned.value.adjustmentIds;
    if (first === undefined || second === undefined) throw new Error('no pair');
    await removeAdjustment(l.owner, { seasonId: l.seasonId, adjustmentId: second }, deps);
    const listed = await listBinPart(l.owner, {}, deps);
    const items = listed.ok ? listed.value.items.filter((i) => i.kind === 'adjustment') : [];
    expect(items.map((i) => i.id)).toEqual([first]);
    expect(items[0]?.secondName).not.toBeNull();

    const back = await restoreAdjustment(l.owner, { adjustmentId: second }, deps);
    expect(back).toEqual({
      ok: true,
      value: { seasonId: l.seasonId, adjustmentIds: [first, second].sort() },
    });
    expect(await winsOf(away)).toBe(1);
    expect(await winsOf(home)).toBe(0);
  });

  it('is purged after 30 days, and league B’s with it untouched', async () => {
    const a = await league();
    const b = await league();
    const adjustmentA = await binnedAdjustment(a, await a.team());
    const adjustmentB = await binnedAdjustment(b, await b.team());
    await pglite.query(
      `update standings_adjustments set deleted_at = now() - interval '31 days' where id in ($1, $2)`,
      [adjustmentA, adjustmentB],
    );
    const context = { leagueId: a.leagueId, accountId: null, requestId: 'job-1' };
    const purged = await deps.transaction(context, (tx) =>
      emptyBin(tx as never, context, new Date()),
    );
    expect(purged).toMatchObject({ adjustments: 1 });
    expect(await binnedAt(adjustmentB)).not.toBeNull();
    const gone = await pglite.query('select 1 from standings_adjustments where id = $1', [
      adjustmentA,
    ]);
    expect(gone.rows).toEqual([]);
  });
});
