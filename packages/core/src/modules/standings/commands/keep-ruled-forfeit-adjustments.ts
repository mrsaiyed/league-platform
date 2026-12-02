// Sets a ruled forfeit's result by two standings adjustments (S-300, step 2.287; fix round
// 1 of lane 2.286, M1): for the transfers of history only (a source transfer), as
// games.keep_ruled_forfeit is. A game the old site scored and then ruled a forfeit comes
// across as played; when its score does not already give the ruled result, the team ruled
// against takes a loss for its win (or tie) and the other team the other way round, saved
// as a pair (T-307) that names the game in a column of its own (0064), never by its reason
// text. Made once per game: if the game has ever had them, binned or not, nothing is
// added, so one the owner took off is never brought back. Reopening the game bins the
// two (games.reopen_game). Holds the game's lock, then the season's, as an overturn does
// (T-111). Logged as two adjustments added (A-6). No website file names it
// (fixed-id-internal.test.ts). Refused in an archived season (O-12), as
// games.keep_ruled_forfeit is: the pair and the ruling are kept together or not at all.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../../access/index.ts';
import { mayAdjustStandings } from '../policy.ts';
import type { StandingsTx } from '../ports.ts';
import { rebuildSeason } from '../rebuild-season.ts';

export type KeepRuledForfeitAdjustmentsError =
  | { readonly code: 'season-not-found' | 'game-not-found' | 'team-not-found' | 'not-allowed' }
  | { readonly code: 'adjustment-not-counted'; readonly reason: string };

export const keepRuledForfeitAdjustments = defineCommand({
  name: 'standings.keep_ruled_forfeit_adjustments',
  permission: 'standings.adjust',
  input: z.object({
    seasonId: z.uuid(),
    gameId: z.uuid(),
    forfeitingTeamId: z.uuid(),
    reason: z.string().trim().min(1).max(500),
  }),
  allowed: (context, input, tx: StandingsTx) => mayAdjustStandings(context, tx, input.seasonId),
  refusedInArchivedSeason: (input, tx) => tx.games.seasonArchived(input.seasonId),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ adjustmentIds: readonly string[] }, KeepRuledForfeitAdjustmentsError>> => {
    if ((await tx.games.findSeason(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    if (context.accountId === null) return fail({ code: 'not-allowed' });
    if (!(await tx.scoringSessions.lockGame(input.gameId))) {
      return fail({ code: 'game-not-found' });
    }
    await tx.standings.lockSeason(input.seasonId);
    const game = (await tx.games.listDecided(input.seasonId)).find((g) => g.id === input.gameId);
    if (game === undefined || game.homeScore === null || game.awayScore === null) {
      return fail({ code: 'game-not-found' });
    }
    const loser = input.forfeitingTeamId;
    if (loser !== game.homeTeamId && loser !== game.awayTeamId) {
      return fail({ code: 'team-not-found' });
    }
    // Once per game, whatever became of them (M1): never added again.
    if (await tx.standings.hadRuledForfeitAdjustments(input.gameId)) {
      return ok({ adjustmentIds: [] });
    }
    const winner = loser === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
    const loserScore = loser === game.homeTeamId ? game.homeScore : game.awayScore;
    const winnerScore = loser === game.homeTeamId ? game.awayScore : game.homeScore;
    // The score already gives the ruled result: nothing to set.
    if (loserScore < winnerScore) return ok({ adjustmentIds: [] });
    const tie = loserScore === winnerScore;
    const half = (
      teamId: string,
      change: { readonly wins: number; readonly losses: number; readonly ties: number },
    ) => ({
      teamId,
      ...change,
      points: 0,
      reason: input.reason,
      accountId: context.accountId ?? '',
      ruledForfeitGameId: input.gameId,
    });
    const loserChange = tie ? { wins: 0, ties: -1, losses: 1 } : { wins: -1, ties: 0, losses: 1 };
    const winnerChange = tie ? { wins: 1, ties: -1, losses: 0 } : { wins: 1, ties: 0, losses: -1 };
    const first = await tx.standings.addAdjustment(input.seasonId, half(loser, loserChange));
    const second = await tx.standings.addAdjustment(input.seasonId, {
      ...half(winner, winnerChange),
      pairedWith: first,
    });
    const rebuilt = await rebuildSeason(tx, input.seasonId);
    const problem = rebuilt.problems.find(
      (p) => p.kind === 'adjustment' && (p.id === first || p.id === second),
    );
    // Refusing rolls the whole command back, both halves with it.
    if (problem !== undefined) {
      return fail({ code: 'adjustment-not-counted', reason: problem.reason });
    }
    for (const [adjustment, team, change] of [
      [first, loser, loserChange],
      [second, winner, winnerChange],
    ] as const) {
      await recordActivity(tx, context, {
        action: 'standings.add_adjustment',
        target: { type: 'season', id: input.seasonId },
        details: { adjustment, team, reason: input.reason, ...change, points: 0 },
      });
    }
    return ok({ adjustmentIds: [first, second] });
  },
});
