// Reopens a decided game (P7 §5.5, T6 §8): a final score or a forfeit is taken back so
// it can be fixed and decided again. It needs `games.correct` and a reason, and writes
// a game_corrections row in the same transaction (S-7): the database refuses to change
// a decided game's result without one. The row holds the result before and after as
// numbers only (T-220). A game entered by hand goes back to scheduled with no score,
// to be entered again. A tracked game (one with a saved state and plays: the players
// added at its scorer's table are events but not plays, record 058) is handed back to its
// tracker (step 2.30, T6 §8): live again with the score its plays give, to be fixed
// with the tracker's own tools and ended again (finish-tracked-game.ts). It takes the
// game's lock first, as every command that writes a live game does (T-111). Announces
// `games.reopened` (T-24), so standings can follow in the same transaction. A ruled
// forfeit's two standings adjustments (S-300) are binned with the reopening.
import { z } from 'zod';
import { correctionFits } from '../correction-size.ts';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { gameReopened, type GameReopened } from '../../../events/game-events.ts';
import { correctionReason, gameVersion, isDecided } from '../game-fields.ts';
import { handBackTrackedGame } from '../finish-tracked-game.ts';
import { sheetToKeep } from '../kept-sheet.ts';
import { binRulingAdjustments } from '../ruled-forfeit-adjustments.ts';
import { gameScope, mayChangeGames } from '../policy.ts';
import type { TrackerTx } from '../ports.ts';

export type ReopenGameError = {
  readonly code:
    | 'game-not-found'
    | 'changed-since-read'
    | 'game-not-decided'
    | 'not-allowed'
    | 'result-overturned'
    /** More than a correction may keep (correction-size.ts). */
    | 'correction-too-large';
};

export const reopenGame = defineCommand({
  name: 'games.reopen_game',
  permission: 'games.correct',
  input: z.object({ gameId: z.uuid(), version: gameVersion, reason: correctionReason }),
  allowed: async (context, input, tx: TrackerTx) =>
    mayChangeGames(context, tx, 'games.correct', await gameScope(tx, input.gameId)),
  run: async ({
    context,
    input,
    tx,
    emit,
  }): Promise<Result<{ version: number }, ReopenGameError>> => {
    if (!(await tx.scoringSessions.lockGame(input.gameId))) return fail({ code: 'game-not-found' });
    const game = await tx.games.find(input.gameId);
    if (game === undefined || game.binned) return fail({ code: 'game-not-found' });
    if (game.version !== input.version) return fail({ code: 'changed-since-read' });
    // A correction names who made it; with no account there is no one to name.
    if (context.accountId === null) return fail({ code: 'not-allowed' });
    if (!isDecided(game.status)) return fail({ code: 'game-not-decided' });
    // An overturn rules on this result: a correction could flip it the wrong way (S-85).
    if (game.overturned === true) return fail({ code: 'result-overturned' });
    // The result before is kept in the correction. By hand: back to scheduled with the
    // scores cleared. Tracked: back to the tracker, live with its plays' score.
    // A game whose only events are players added at its table, then entered from paper,
    // is a game entered by hand: handing it to the tracker would rebuild its lines from
    // a state with no plays and lose the box score (record 058).
    const found = await tx.liveGames.findState(game.id);
    const saved = found !== undefined && (await tx.games.hasPlays(game.id)) ? found : undefined;
    const after =
      saved === undefined
        ? { status: 'scheduled', homeScore: null, awayScore: null }
        : await handBackTrackedGame(tx, game, saved, context.accountId, crypto.randomUUID());
    // By hand, the box score's lines are kept too, ids and numbers only, so the save after
    // this may remove or replace them and the sheet can still be put back (T-365). A
    // tracked game's lines follow its plays, which stay.
    const sheet = saved === undefined ? await sheetToKeep(tx, game) : undefined;
    const correction = {
      gameId: game.id,
      accountId: context.accountId,
      reason: input.reason,
      before: {
        version: 1 as const,
        status: game.status,
        homeScore: game.homeScore,
        awayScore: game.awayScore,
        ...(sheet === undefined ? {} : { sheet }),
      },
      after: { version: 1 as const, ...after },
    };
    // Too large to keep is refused in words, before anything is written (step 2.327).
    if (!correctionFits(correction)) return fail({ code: 'correction-too-large' });
    await tx.games.addCorrection(correction);
    // A game reopened is not final: it loses its overtime count until it ends again.
    const updated = await tx.games.setResult(
      game.id,
      { ...after, decided: false, overtimePeriods: null },
      input.version,
    );
    if (updated === undefined) return fail({ code: 'changed-since-read' });
    // A ruled forfeit's two standings adjustments go with it (S-300, H1).
    const binned = await binRulingAdjustments(tx, context, game.id);
    await recordActivity(tx, context, {
      action: 'games.reopen_game',
      target: { type: 'game', id: game.id },
      ...(binned === 0 ? {} : { details: { adjustmentsRemoved: binned } }),
    });
    const event: GameReopened = {
      type: gameReopened,
      leagueId: context.leagueId,
      gameId: game.id,
      seasonId: game.seasonId,
    };
    emit(event);
    return ok({ version: updated });
  },
});
