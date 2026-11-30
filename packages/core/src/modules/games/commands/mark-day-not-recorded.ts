// Marks a game as one whose day the old site never recorded (S-216, step 2.259): for the
// transfers of history only (a source transfer, T-807), as addHistoryToRoster is. The
// transfer worked the day out (the same week's other games, else the week before plus
// seven days, else the season's last day); the game's page says so in plain words, and
// the admin's own change of the day clears the mark. No website file names it
// (fixed-id-internal.test.ts lists the history commands), so no person's form reaches it.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { gameScope, mayChangeGames } from '../policy.ts';
import type { GamesTx } from '../ports.ts';
import { gameInArchivedSeason } from '../archived-season.ts';

export type MarkDayNotRecordedError = { readonly code: 'game-not-found' };

export const markDayNotRecorded = defineCommand({
  name: 'games.mark_day_not_recorded',
  permission: 'games.results',
  refusedInArchivedSeason: gameInArchivedSeason,
  input: z.object({ gameId: z.uuid() }),
  allowed: async (context, input, tx: GamesTx) =>
    mayChangeGames(context, tx, 'games.results', await gameScope(tx, input.gameId)),
  run: async ({ context, input, tx }): Promise<Result<null, MarkDayNotRecordedError>> => {
    if (!(await tx.games.flagDayNotRecorded(input.gameId))) return fail({ code: 'game-not-found' });
    await recordActivity(tx, context, {
      action: 'games.mark_day_not_recorded',
      target: { type: 'game', id: input.gameId },
      details: {},
    });
    return ok(null);
  },
});
