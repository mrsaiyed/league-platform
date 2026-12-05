// Brings a standings adjustment back from the bin (A-5, S-10, step 2.91): the bin's
// "Bring it back" for an adjustment that was taken off. The two halves of an overturned
// or awarded game come back together (T-307). It is put back the way one is added: the
// season's standings are worked out again at once, and an adjustment the calculation
// would now leave out (it would take a count below zero) is refused and nothing changes.
// Whoever may take an adjustment off may restore it: `standings.adjust` at the season's
// program. Logged (A-6).
//
// An overturn names its game (S-85), so it comes back only while that game is still
// decided with the same winner and has no other overturn: otherwise the record would
// no longer add up, and the admin overturns it again from Standings instead (T-573).
// A half whose team is in the bin waits for the team (as a game does). An archived
// season is read-only (O-12): a restore there is refused; the admin adds the
// adjustment again with its reason instead (T-574).
//
// A ruled forfeit's pair (S-300) comes back only while its game still has the kept
// ruling: a reopening takes the ruling off with the pair, and a game since recorded
// another way would otherwise have its result moved again (lane 2.286, C1).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../../access/index.ts';
import { mayAdjustStandings } from '../policy.ts';
import type { StandingsTx } from '../ports.ts';
import { rebuildSeason } from '../rebuild-season.ts';

export type RestoreAdjustmentError =
  | {
      readonly code:
        | 'adjustment-not-found'
        | 'adjustment-team-in-bin'
        | 'adjustment-game-changed'
        | 'game-already-overturned';
    }
  | { readonly code: 'adjustment-not-counted'; readonly reason: string };

export type RestoredAdjustment = {
  readonly seasonId: string;
  /** The ids brought back: one, or both halves of a pair. */
  readonly adjustmentIds: readonly string[];
};

export const restoreAdjustment = defineCommand({
  name: 'standings.restore_adjustment',
  permission: 'standings.adjust',
  input: z.object({ adjustmentId: z.uuid() }),
  allowed: async (context, input, tx: StandingsTx) =>
    mayAdjustStandings(
      context,
      tx,
      (await tx.standings.findBinnedAdjustment(input.adjustmentId))?.seasonId,
    ),
  refusedInArchivedSeason: async (input, tx: StandingsTx) => {
    const found = await tx.standings.findBinnedAdjustment(input.adjustmentId);
    return found !== undefined && tx.games.seasonArchived(found.seasonId);
  },
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<RestoredAdjustment, RestoreAdjustmentError>> => {
    const found = await tx.standings.findBinnedAdjustment(input.adjustmentId);
    if (found === undefined) return fail({ code: 'adjustment-not-found' });
    const { seasonId, gameId, ruledForfeitGameId } = found;
    // The game's lock before the season's, the order an overturn and a reopen take them in.
    const lockedGame = gameId ?? ruledForfeitGameId;
    if (lockedGame !== null && !(await tx.scoringSessions.lockGame(lockedGame))) {
      return fail({ code: 'adjustment-game-changed' });
    }
    if (ruledForfeitGameId !== null) {
      const game = await tx.games.find(ruledForfeitGameId);
      if (game?.ruledForfeit !== true) return fail({ code: 'adjustment-game-changed' });
    }
    await tx.standings.lockSeason(seasonId);
    if (gameId !== null) {
      const others = await tx.standings.listAdjustments(seasonId);
      if (others.some((a) => a.gameId === gameId)) {
        return fail({ code: 'game-already-overturned' });
      }
    }
    const ids = await tx.standings.restoreAdjustment(seasonId, input.adjustmentId);
    if (ids.length === 0) return fail({ code: 'adjustment-not-found' });
    // Refusing from here on rolls the whole command back, the restore with it.
    const back = (await tx.standings.listAdjustments(seasonId)).filter((a) => ids.includes(a.id));
    const teams = new Set((await tx.standings.listTeams(seasonId)).map((t) => t.teamId));
    if (back.some((a) => !teams.has(a.teamId))) return fail({ code: 'adjustment-team-in-bin' });
    if (gameId !== null) {
      const game = (await tx.games.listDecided(seasonId)).find((g) => g.id === gameId);
      const loses = back.find((a) => a.wins < 0)?.teamId;
      if (game === undefined || loses === undefined || winnerOf(game) !== loses) {
        return fail({ code: 'adjustment-game-changed' });
      }
    }
    const rebuilt = await rebuildSeason(tx, seasonId);
    const problem = rebuilt.problems.find((p) => p.kind === 'adjustment' && ids.includes(p.id));
    if (problem !== undefined) {
      return fail({ code: 'adjustment-not-counted', reason: problem.reason });
    }
    await recordActivity(tx, context, {
      action: 'standings.restore_adjustment',
      target: { type: 'season', id: seasonId },
      details: { adjustment: input.adjustmentId, restored: ids.length },
    });
    return ok({ seasonId, adjustmentIds: ids });
  },
});

/** The winner a decided game's scores give (as overturn-result.ts reads it). */
function winnerOf(game: {
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
}): string | null {
  if (game.homeScore === null || game.awayScore === null) return null;
  if (game.homeScore > game.awayScore) return game.homeTeamId;
  if (game.awayScore > game.homeScore) return game.awayTeamId;
  return null;
}
