// markDayNotRecorded: a test beside the command (step 2.334, T-1032). A transfer-only command: the
// admin's own write, refused to a role that may not change games, refused in an archived
// season (O-12), and answered "game-not-found" for a game that is not there.
import { describe, expect, it } from 'vitest';
import {
  editorGrant,
  editorId,
  game,
  gameUuid,
  memoryGames,
  ownerId,
} from '../memory-games.test-helper.ts';
import { markDayNotRecorded } from './mark-day-not-recorded.ts';

const gameId = gameUuid(1);
const input = { gameId };
const mine = game(1);

describe('markDayNotRecorded', () => {
  it('keeps the mark and logs who did it', async () => {
    const { db, deps, as } = memoryGames({ games: [mine] });
    expect(await markDayNotRecorded(as(ownerId), input, deps)).toEqual({ ok: true, value: null });
    expect(db.state.activity).toMatchObject([
      {
        actorAccountId: ownerId,
        action: 'games.mark_day_not_recorded',
        targetType: 'game',
        targetId: gameId,
        details: {},
      },
    ]);
  });

  it('answers game-not-found for a game that is not there, and writes nothing', async () => {
    const { db, deps, as } = memoryGames({ games: [] });
    expect(await markDayNotRecorded(as(ownerId), input, deps)).toEqual({
      ok: false,
      error: { code: 'game-not-found' },
    });
    expect(db.state.activity).toEqual([]);
  });

  it('refuses an editor, who may not change games', async () => {
    const { db, deps, as } = memoryGames({ games: [mine], grants: [editorGrant] });
    expect(await markDayNotRecorded(as(editorId), input, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(db.state.activity).toEqual([]);
  });

  it('is refused in an archived season, even for the owner', async () => {
    const { db, deps, as } = memoryGames({ games: [mine] });
    db.state.seasons = db.state.seasons.map((x) => ({ ...x, status: 'completed' }));
    expect(await markDayNotRecorded(as(ownerId), input, deps)).toMatchObject({
      ok: false,
      error: { code: 'season-archived' },
    });
    expect(db.state.activity).toEqual([]);
  });
});
