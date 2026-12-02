// Keeps which team the old site ruled a played game a forfeit against (S-300, T-940, step
// 2.287): for the transfers of history only (a source transfer), as keepForfeitOldScore is.
// When the owner counts the old site's numbers (the default), such a game comes across as
// played, with its box score and old score; its result is set to the ruling by a standings
// adjustment, and this mark lets its page say "Ruled a forfeit by the league; the numbers
// count as played". Any change of the result clears it. No website file names it
// (fixed-id-internal.test.ts), so no person's form reaches it.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { gameScope, mayChangeGames } from '../policy.ts';
import type { GamesTx } from '../ports.ts';
import { gameInArchivedSeason } from '../archived-season.ts';

export type KeepRuledForfeitError = { readonly code: 'game-not-found' };

export const keepRuledForfeit = defineCommand({
  name: 'games.keep_ruled_forfeit',
  permission: 'games.results',
  refusedInArchivedSeason: gameInArchivedSeason,
  input: z.object({ gameId: z.uuid(), forfeitingTeamId: z.uuid() }),
  allowed: async (context, input, tx: GamesTx) =>
    mayChangeGames(context, tx, 'games.results', await gameScope(tx, input.gameId)),
  run: async ({ context, input, tx }): Promise<Result<null, KeepRuledForfeitError>> => {
    const kept = await tx.games.storeRuledForfeit(input.gameId, input.forfeitingTeamId);
    if (!kept) return fail({ code: 'game-not-found' });
    await recordActivity(tx, context, {
      action: 'games.keep_ruled_forfeit',
      target: { type: 'game', id: input.gameId },
      details: { team: input.forfeitingTeamId },
    });
    return ok(null);
  },
});
