// A season's playoff bracket as the admin sees it (step 2.304, P7 §4.5): the layout as
// laid out, each slot filled from its games and the standings' seeds (T-943, S-303), and
// each slot whose game was already played or started while a side waits, because a game
// before it was reopened: the screen says so. It changes nothing, but runs in the shape
// of a command (record 014). Needs `schedule.read` at the season's program, in any state
// of the league.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import {
  fillBracket,
  placedToSlots,
  type BracketGame,
  type FilledSlot,
  type PlacedSlot,
} from '../bracket.ts';
import { maySeeSchedule } from '../policy.ts';
import type { SchedulingTx } from '../ports.ts';

export type BracketView = {
  readonly layout: readonly PlacedSlot[];
  /** Each slot filled, in round and place order; `slotId` is its place, "2-1". */
  readonly filled: readonly FilledSlot[];
  /** The layout's games that are not in the bin. */
  readonly games: readonly BracketGame[];
  /** The places of slots whose game was played or started while a side waits. */
  readonly waitingAfterReopen: readonly string[];
};

/**
 * A season's bracket as the public schedule shows it (step 2.304 part b): the same view,
 * and the name of each team it names. Read only for a season the public may see.
 */
export type PublicBracket = {
  readonly view: BracketView;
  readonly teams: readonly { readonly id: string; readonly name: string }[];
};

export type GetBracketError = { readonly code: 'season-not-found' };

/** What a bracket shows, from what the store holds. Shared with the public schedule. */
export function bracketView(
  layout: readonly PlacedSlot[],
  games: readonly BracketGame[],
  seeds: readonly string[],
): BracketView {
  const filled = fillBracket(placedToSlots(layout), games, seeds);
  const gameOf = new Map(games.map((g) => [g.id, g]));
  const slotOf = new Map(placedToSlots(layout).map((s) => [s.id, s]));
  const waitingAfterReopen = filled.flatMap((f) => {
    const gameId = slotOf.get(f.slotId)?.gameId ?? null;
    const game = gameId === null ? undefined : gameOf.get(gameId);
    const begun = game !== undefined && ['live', 'final', 'forfeit'].includes(game.status);
    return begun && (f.home === null || f.away === null) ? [f.slotId] : [];
  });
  return { layout, filled, games, waitingAfterReopen };
}

export const getBracket = defineCommand({
  name: 'scheduling.get_bracket',
  permission: 'schedule.read',
  input: z.object({ seasonId: z.uuid() }),
  allowed: (context, input, tx: SchedulingTx) => maySeeSchedule(context, tx, input.seasonId),
  run: async ({ input, tx }): Promise<Result<BracketView, GetBracketError>> => {
    if ((await tx.scheduling.findSeason(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const layout = await tx.scheduling.listBracket(input.seasonId);
    const gameIds = layout.flatMap((s) => (s.gameId === null ? [] : [s.gameId]));
    const games = await tx.scheduling.bracketGames(input.seasonId, gameIds);
    const seeds = await tx.scheduling.bracketSeeds(input.seasonId);
    return ok(bracketView(layout, games, seeds));
  },
});
