// keepForfeitOldScore: a test beside the command (step 2.334, T-1032). A transfer-only command: the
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
import { keepForfeitOldScore } from './keep-forfeit-old-score.ts';

const gameId = gameUuid(1);
const input = { gameId, home: 21, away: 14 };
const mine = game(1, { status: 'forfeit' });

describe('keepForfeitOldScore', () => {
  it('keeps the mark and logs who did it', async () => {
    const { db, deps, as } = memoryGames({ games: [mine] });
    expect(await keepForfeitOldScore(as(ownerId), input, deps)).toEqual({ ok: true, value: null });
    expect(db.state.activity).toMatchObject([
      {
        actorAccountId: ownerId,
        action: 'games.keep_forfeit_old_score',
        targetType: 'game',
        targetId: gameId,
        details: { home: 21, away: 14 },
      },
    ]);
  });

  it('answers game-not-found for a game that is not there, and writes nothing', async () => {
    const { db, deps, as } = memoryGames({ games: [] });
    expect(await keepForfeitOldScore(as(ownerId), input, deps)).toEqual({
      ok: false,
      error: { code: 'game-not-found' },
    });
    expect(db.state.activity).toEqual([]);
  });

  it('refuses an editor, who may not change games', async () => {
    const { db, deps, as } = memoryGames({ games: [mine], grants: [editorGrant] });
    expect(await keepForfeitOldScore(as(editorId), input, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(db.state.activity).toEqual([]);
  });

  it('is refused in an archived season, even for the owner', async () => {
    const { db, deps, as } = memoryGames({ games: [mine] });
    db.state.seasons = db.state.seasons.map((x) => ({ ...x, status: 'completed' }));
    expect(await keepForfeitOldScore(as(ownerId), input, deps)).toMatchObject({
      ok: false,
      error: { code: 'season-archived' },
    });
    expect(db.state.activity).toEqual([]);
  });
});
