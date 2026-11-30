// Keeps the old site's score of a game it ruled a forfeit (S-218, T-806, step 2.259): for
// the transfers of history only (a source transfer), as markDayNotRecorded is. The platform
// keeps no score and no lines for a forfeit (recordForfeit takes a box score's lines away,
// S-27), so a game the old site scored and then ruled a forfeit comes over as that forfeit
// and its old score is kept as two numbers, never typed text; the game's page says in fixed
// words that they are not counted. The admin may reopen the game and record it as played.
// No website file names it (fixed-id-internal.test.ts), so no person's form reaches it.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { gameScope, mayChangeGames } from '../policy.ts';
import type { GamesTx } from '../ports.ts';
import { gameInArchivedSeason } from '../archived-season.ts';

export type KeepForfeitOldScoreError = { readonly code: 'game-not-found' };

const points = z.number().int().min(0).max(999);

export const keepForfeitOldScore = defineCommand({
  name: 'games.keep_forfeit_old_score',
  permission: 'games.results',
  refusedInArchivedSeason: gameInArchivedSeason,
  input: z.object({ gameId: z.uuid(), home: points, away: points }),
  allowed: async (context, input, tx: GamesTx) =>
    mayChangeGames(context, tx, 'games.results', await gameScope(tx, input.gameId)),
  run: async ({ context, input, tx }): Promise<Result<null, KeepForfeitOldScoreError>> => {
    const kept = await tx.games.storeForfeitOldScore(input.gameId, {
      home: input.home,
      away: input.away,
    });
    if (!kept) return fail({ code: 'game-not-found' });
    await recordActivity(tx, context, {
      action: 'games.keep_forfeit_old_score',
      target: { type: 'game', id: input.gameId },
      details: { home: input.home, away: input.away },
    });
    return ok(null);
  },
});
