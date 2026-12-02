// Marks a round of a season's schedule "Playoffs", or takes the mark off (step 2.302,
// S-298, P7 §4.5): every game of the round, in the bin or not, moves to the season's
// playoff stage (made the first time) or back to its regular season, and the standings
// are worked out again in the same transaction, so they count the regular season only.
// While no game of the round is decided the mark goes on and off freely; once one is
// final or a forfeit, a reason is needed and each decided game moved gets a correction
// with it (S-7: the database refuses a decided game's stage change without one). In an
// archived season only a change with a reason passes (O-12, as every standings
// correction). Needs `schedule.publish` at the season's program (T-938); logged (A-6).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../../access/index.ts';
import type { GameResultDocument } from '../../games/index.ts';
import { unexplainedInArchivedSeason } from '../archived-season.ts';
import { mayMarkPlayoffs } from '../policy.ts';
import type { RoundGame, StandingsTx } from '../ports.ts';
import { rebuildSeason, type SeasonRebuilt } from '../rebuild-season.ts';

export type MarkPlayoffRoundError =
  | { readonly code: 'season-not-found' | 'round-not-found' | 'round-has-no-games' }
  | { readonly code: 'not-allowed' }
  /** A game of the round is decided: the change needs a reason (S-7). */
  | { readonly code: 'reason-needed'; readonly decided: number }
  /**
   * A game of the round has an overturn in the standings (S-85): the regular-season table
   * would keep the adjustment of a game it no longer counts. Its removal comes first.
   */
  | { readonly code: 'round-has-overturned-game' };

export type PlayoffRoundMarked = {
  /** Games moved; 0 when the round already was as asked. */
  readonly moved: number;
  /** Decided games among them, each with its correction. */
  readonly corrected: number;
  readonly rebuilt: SeasonRebuilt;
};

const decided = (game: RoundGame): boolean => game.status === 'final' || game.status === 'forfeit';

const resultOf = (game: RoundGame): GameResultDocument => ({
  version: 1,
  status: game.status,
  homeScore: game.homeScore,
  awayScore: game.awayScore,
});

export const markPlayoffRound = defineCommand({
  name: 'standings.mark_playoff_round',
  permission: 'schedule.publish',
  input: z.object({
    seasonId: z.uuid(),
    roundId: z.uuid(),
    playoff: z.boolean(),
    reason: z.string().trim().min(1).max(500).optional(),
  }),
  allowed: (context, input, tx: StandingsTx) => mayMarkPlayoffs(context, tx, input.seasonId),
  refusedInArchivedSeason: (input, tx) =>
    unexplainedInArchivedSeason(input.seasonId, input.reason, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<PlayoffRoundMarked, MarkPlayoffRoundError>> => {
    if ((await tx.games.findSeason(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    if (context.accountId === null) return fail({ code: 'not-allowed' });
    // The season's lock first: a result saved at the same time is worked out before or
    // after the move, never with the round half moved.
    await tx.standings.lockSeason(input.seasonId);
    const games = await tx.standings.listRoundGames(input.seasonId, input.roundId);
    if (games === undefined) return fail({ code: 'round-not-found' });
    if (games.length === 0) return fail({ code: 'round-has-no-games' });
    const moving = games.filter((g) => g.playoff !== input.playoff);
    const corrected = moving.filter(decided);
    if (input.playoff && moving.length > 0) {
      const overturned = new Set(
        (await tx.standings.listAdjustments(input.seasonId)).map((a) => a.gameId),
      );
      if (moving.some((g) => overturned.has(g.id))) {
        return fail({ code: 'round-has-overturned-game' });
      }
    }
    if (corrected.length > 0 && input.reason === undefined) {
      return fail({ code: 'reason-needed', decided: corrected.length });
    }
    if (moving.length > 0) {
      await tx.standings.moveGamesToStage(
        input.seasonId,
        moving.map((g) => g.id),
        input.playoff ? 'playoff' : 'regular',
      );
      // The result itself is unchanged: the correction carries the reason (S-7).
      for (const game of corrected) {
        await tx.games.addCorrection({
          gameId: game.id,
          accountId: context.accountId,
          reason: input.reason ?? '',
          before: resultOf(game),
          after: resultOf(game),
        });
      }
    }
    const rebuilt = await rebuildSeason(tx, input.seasonId);
    await recordActivity(tx, context, {
      action: 'standings.mark_playoff_round',
      target: { type: 'season', id: input.seasonId },
      details: { round: input.roundId, playoff: input.playoff, moved: moving.length },
    });
    return ok({ moved: moving.length, corrected: corrected.length, rebuilt });
  },
});
