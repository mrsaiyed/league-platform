// Step 2.326 (1): a game postponed or called off after the draft moved it keeps that when
// the draft is published; the preview names it. A postponed game the draft moves after the
// postponement is still given its new date (T-326).
import { describe, expect, it } from 'vitest';
import {
  court,
  gameUuid,
  memoryScheduling,
  ownerId,
  roundUuid,
  schedulerGrant,
  seasonId,
  teamUuid,
  venue,
  venueUuid,
} from '../memory-scheduling.test-helper.ts';
import type { ScheduleGame } from '../rules/schedule-types.ts';
import { moveDraftGame } from './move-draft-game.ts';
import { moveDraftGames } from './move-draft-games.ts';
import { previewSchedulePublish } from './preview-schedule-publish.ts';
import { publishSchedule } from './publish-schedule.ts';
import { swapDraftGames } from './swap-draft-games.ts';

const game = (n: number, over: Partial<ScheduleGame> = {}): ScheduleGame => ({
  id: gameUuid(n),
  roundId: roundUuid(1),
  date: '2026-10-04',
  time: '18:00',
  venueId: venueUuid(1),
  court: 'Court 1',
  homeTeamId: teamUuid(1),
  awayTeamId: teamUuid(2),
  status: 'scheduled',
  recording: 'final-score',
  ...over,
});

const world = (games: ScheduleGame[]) =>
  memoryScheduling({
    venues: [venue(1)],
    courts: [court(1, 1), court(2, 1)],
    teamIds: [1, 2, 3, 4].map(teamUuid),
    grants: [schedulerGrant],
    latestRevision: 1,
    schedule: {
      rounds: [
        { id: roundUuid(1), number: 1, label: 'Week 1', date: '2026-10-04' },
        { id: roundUuid(2), number: 2, label: 'Week 2', date: '2026-10-11' },
      ],
      games,
    },
  });

const to = { roundId: roundUuid(2), date: '2026-10-11', time: '19:00', venueId: venueUuid(1) };
const basis = { seasonId, basedOnRevision: 1, version: null, draftId: null };

type World = ReturnType<typeof world>;

/** The game as the results side changes it, outside the draft. */
const setStatus = (w: World, n: number, status: ScheduleGame['status']) => {
  w.db.state.schedule = {
    ...w.db.state.schedule,
    games: w.db.state.schedule.games.map((g) => (g.id === gameUuid(n) ? { ...g, status } : g)),
  };
};

const publish = async (w: World) => {
  const draft = w.db.state.draft;
  if (draft === undefined) throw new Error('no draft');
  return publishSchedule(
    w.as(ownerId),
    { seasonId, basedOnRevision: 1, draftId: draft.id, version: draft.version },
    w.deps,
  );
};

describe('publishing keeps what was done to a game after the draft moved it (step 2.326)', () => {
  it.each(['postponed', 'cancelled'] as const)(
    'a game %s after the draft moved it is not moved, and the preview names it',
    async (status) => {
      const w = world([
        game(1),
        game(2, { homeTeamId: teamUuid(3), awayTeamId: teamUuid(4), court: 'Court 2' }),
      ]);
      const one = await moveDraftGame(
        w.as(ownerId),
        { ...basis, gameId: gameUuid(1), ...to, court: 'Court 1' },
        w.deps,
      );
      expect(one.ok).toBe(true);
      const two = await moveDraftGame(
        w.as(ownerId),
        {
          ...basis,
          version: w.db.state.draft?.version ?? null,
          draftId: w.db.state.draft?.id ?? null,
          gameId: gameUuid(2),
          ...to,
          court: 'Court 2',
        },
        w.deps,
      );
      expect(two.ok).toBe(true);
      setStatus(w, 1, status);

      const preview = await previewSchedulePublish(w.as(ownerId), { seasonId }, w.deps);
      expect(preview).toMatchObject({
        ok: true,
        value: { keptGames: [gameUuid(1)], canPublish: true },
      });
      if (!preview.ok) return;
      expect(preview.value.summary.gamesMoved).toEqual([gameUuid(2)]);

      expect((await publish(w)).ok).toBe(true);
      // Only the other game moves; the postponed or called-off game keeps its date and status.
      expect(w.db.state.updated.map((u) => u.gameId)).toEqual([gameUuid(2)]);
      expect(JSON.stringify(w.db.state.updated)).not.toContain('"status":"scheduled"');
    },
  );

  it('a game postponed after "Move several games" ticked it keeps its postponement', async () => {
    const w = world([game(1)]);
    const moved = await moveDraftGames(
      w.as(ownerId),
      { ...basis, moves: [{ gameId: gameUuid(1), ...to, court: 'Court 1' }] },
      w.deps,
    );
    expect(moved.ok).toBe(true);
    setStatus(w, 1, 'postponed');
    const preview = await previewSchedulePublish(w.as(ownerId), { seasonId }, w.deps);
    // Nothing else is in the draft, so nothing is left to publish, and nothing is undone.
    expect(preview).toMatchObject({ ok: true, value: { keptGames: [gameUuid(1)] } });
    expect(w.db.state.updated).toEqual([]);
  });

  it('a swap with a game postponed since leaves both games where they are', async () => {
    const w = world([
      game(1),
      game(2, { homeTeamId: teamUuid(3), awayTeamId: teamUuid(4), date: '2026-10-11' }),
    ]);
    const swapped = await swapDraftGames(
      w.as(ownerId),
      { ...basis, gameId: gameUuid(1), otherGameId: gameUuid(2) },
      w.deps,
    );
    expect(swapped.ok).toBe(true);
    setStatus(w, 2, 'postponed');
    const preview = await previewSchedulePublish(w.as(ownerId), { seasonId }, w.deps);
    expect(preview).toMatchObject({ ok: true, value: { keptGames: [gameUuid(2)] } });
    if (!preview.ok) return;
    expect(preview.value.summary.gamesMoved).toEqual([]);
  });

  it('a postponed game the draft moves after the postponement is played on its new date (T-326)', async () => {
    const w = world([game(1, { status: 'postponed' })]);
    const moved = await moveDraftGame(
      w.as(ownerId),
      { ...basis, gameId: gameUuid(1), ...to, court: 'Court 1' },
      w.deps,
    );
    expect(moved.ok).toBe(true);
    expect(JSON.stringify(w.db.state.draft?.changes)).toContain('"seen":"postponed"');
    expect((await publish(w)).ok).toBe(true);
    expect(w.db.state.updated).toEqual([
      {
        gameId: gameUuid(1),
        change: { slot: expect.objectContaining({ date: '2026-10-11' }), status: 'scheduled' },
      },
    ]);
  });
});
