import { describe, expect, it } from 'vitest';
import {
  adminOfOtherProgramId,
  game,
  gameId,
  memoryStandings,
  otherProgramAdminGrant,
  ownerId,
  schedulerGrant,
  schedulerId,
  seasonId,
  teamId,
} from '../memory-standings.test-helper.ts';
import { reopenGame } from '../../games/index.ts';
import { addAdjustment } from './add-adjustment.ts';
import { keepRuledForfeitAdjustments } from './keep-ruled-forfeit-adjustments.ts';
import { overturnResult } from './overturn-result.ts';
import { removeAdjustment } from './remove-adjustment.ts';
import { restoreAdjustment } from './restore-adjustment.ts';

// Team 1 beat team 2 60–50.
const games = [
  game(1, 1, 2, {
    status: 'final',
    homeScore: 60,
    awayScore: 50,
    finalizedAt: '2026-12-20T20:00:00.000Z',
  }),
];
const row = (rows: readonly { teamId: string }[] | undefined, n: number) =>
  rows?.find((r) => r.teamId === teamId(n));

describe('restoreAdjustment (step 2.91)', () => {
  it('brings an adjustment back and works the standings out again, as adding one does', async () => {
    const { db, deps, as } = memoryStandings({ games });
    const added = await addAdjustment(
      as(ownerId),
      { seasonId, teamId: teamId(2), wins: 1, reason: 'Won by ruling' },
      deps,
    );
    if (!added.ok) throw new Error(added.error.code);
    const adjustmentId = added.value.adjustmentId;
    await removeAdjustment(as(ownerId), { seasonId, adjustmentId }, deps);
    expect(row(db.state.rows[seasonId], 2)).toMatchObject({ wins: 0 });

    expect(await restoreAdjustment(as(ownerId), { adjustmentId }, deps)).toEqual({
      ok: true,
      value: { seasonId, adjustmentIds: [adjustmentId] },
    });
    expect(row(db.state.rows[seasonId], 2)).toMatchObject({ wins: 1 });
    expect(db.state.activity.at(-1)).toMatchObject({
      action: 'standings.restore_adjustment',
      targetId: seasonId,
    });
    // Out of the bin now: a second restore finds nothing to bring back.
    expect(await restoreAdjustment(as(ownerId), { adjustmentId }, deps)).toEqual({
      ok: false,
      error: { code: 'adjustment-not-found' },
    });
  });

  it('brings both halves of an overturn back, and refuses once the game changed', async () => {
    const { db, deps, as } = memoryStandings({ games });
    const reason = 'Ineligible player';
    await overturnResult(as(ownerId), { seasonId, gameId: gameId(1), reason }, deps);
    const [first, second] = db.state.adjustments.map((a) => a.id);
    if (first === undefined || second === undefined) throw new Error('no pair');
    await removeAdjustment(as(ownerId), { seasonId, adjustmentId: second }, deps);
    const back = await restoreAdjustment(as(ownerId), { adjustmentId: second }, deps);
    expect(back).toEqual({ ok: true, value: { seasonId, adjustmentIds: [first, second].sort() } });
    expect(row(db.state.rows[seasonId], 2)).toMatchObject({ wins: 1, losses: 0 });

    // Taken off again, the game reopened: the overturn no longer fits.
    await removeAdjustment(as(ownerId), { seasonId, adjustmentId: first }, deps);
    const version = db.state.games[0]?.version ?? 1;
    const reopened = await reopenGame(
      as(ownerId),
      { gameId: gameId(1), version, reason: 'Score typed wrong' },
      deps,
    );
    expect(reopened.ok).toBe(true);
    expect(await restoreAdjustment(as(ownerId), { adjustmentId: first }, deps)).toEqual({
      ok: false,
      error: { code: 'adjustment-game-changed' },
    });
    expect(db.state.adjustments.every((a) => a.binned === true)).toBe(true);
  });

  it('brings a ruled forfeit’s pair back only while its game keeps the ruling (C1)', async () => {
    // Team 1 won 60–50 on the court; the old site ruled team 1 forfeited it (S-300).
    const [played] = games;
    if (played === undefined) throw new Error('no game');
    const ruled = [{ ...played, ruledForfeit: true }];
    const { db, deps, as } = memoryStandings({ games: ruled });
    const kept = await keepRuledForfeitAdjustments(
      as(ownerId),
      { seasonId, gameId: gameId(1), forfeitingTeamId: teamId(1), reason: 'Ruled a forfeit' },
      deps,
    );
    if (!kept.ok) throw new Error(kept.error.code);
    const [first] = kept.value.adjustmentIds;
    if (first === undefined) throw new Error('no pair');
    await removeAdjustment(as(ownerId), { seasonId, adjustmentId: first }, deps);
    const back = await restoreAdjustment(as(ownerId), { adjustmentId: first }, deps);
    expect(back.ok).toBe(true);
    expect(row(db.state.rows[seasonId], 2)).toMatchObject({ wins: 1, losses: 0 });

    // Taken off again, and the game's ruling gone (a reopening takes it off): refused.
    await removeAdjustment(as(ownerId), { seasonId, adjustmentId: first }, deps);
    db.state.games[0] = played;
    expect(await restoreAdjustment(as(ownerId), { adjustmentId: first }, deps)).toEqual({
      ok: false,
      error: { code: 'adjustment-game-changed' },
    });
    expect(db.state.adjustments.every((a) => a.binned === true)).toBe(true);
    expect(row(db.state.rows[seasonId], 1)).toMatchObject({ wins: 1, losses: 0 });
  });

  it('refuses a second overturn of the same game, and a team in the bin', async () => {
    const { db, deps, as } = memoryStandings({ games });
    const reason = 'Ineligible player';
    const input = { seasonId, gameId: gameId(1), reason };
    await overturnResult(as(ownerId), input, deps);
    const first = db.state.adjustments[0]?.id ?? '';
    await removeAdjustment(as(ownerId), { seasonId, adjustmentId: first }, deps);
    await overturnResult(as(ownerId), input, deps);
    expect(await restoreAdjustment(as(ownerId), { adjustmentId: first }, deps)).toEqual({
      ok: false,
      error: { code: 'game-already-overturned' },
    });

    const added = await addAdjustment(
      as(ownerId),
      { seasonId, teamId: teamId(1), wins: 1, reason: 'Won by ruling' },
      deps,
    );
    if (!added.ok) throw new Error(added.error.code);
    const { adjustmentId } = added.value;
    await removeAdjustment(as(ownerId), { seasonId, adjustmentId }, deps);
    db.state.teams = db.state.teams.filter((t) => t.teamId !== teamId(1));
    expect(await restoreAdjustment(as(ownerId), { adjustmentId }, deps)).toEqual({
      ok: false,
      error: { code: 'adjustment-team-in-bin' },
    });
    expect(db.state.adjustments.find((a) => a.id === adjustmentId)?.binned).toBe(true);
  });

  it('is refused to whoever may not adjust the season, and in an archived season', async () => {
    const { db, deps, as } = memoryStandings(
      { games, grants: [schedulerGrant, otherProgramAdminGrant] },
      {},
    );
    const added = await addAdjustment(
      as(ownerId),
      { seasonId, teamId: teamId(2), wins: 1, reason: 'Won by ruling' },
      deps,
    );
    if (!added.ok) throw new Error(added.error.code);
    const { adjustmentId } = added.value;
    await removeAdjustment(as(ownerId), { seasonId, adjustmentId }, deps);
    for (const who of [schedulerId, adminOfOtherProgramId, null]) {
      const refused = await restoreAdjustment(as(who), { adjustmentId }, deps);
      expect(refused.ok).toBe(false);
    }
    db.state.archived = [seasonId];
    expect(await restoreAdjustment(as(ownerId), { adjustmentId }, deps)).toEqual({
      ok: false,
      error: { code: 'season-archived' },
    });
    expect(db.state.adjustments[0]?.binned).toBe(true);
  });
});
