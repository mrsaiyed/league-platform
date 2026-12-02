// Moves many games of the schedule draft at once (step 2.237, P7 §4.3): a big league's
// scheduler puts a round's games, or a season's, in their rounds with one save instead of
// one a tap. The moves are saved as one edit of the draft: all of them fit, or none is
// saved. Each move is the same change `move_draft_game` makes.
import { z } from 'zod';
import { defineCommand, type Result } from '../../../command/index.ts';
import {
  checkSlotPlace,
  draftBasis,
  editDraft,
  type DraftEditError,
  type DraftEditValue,
} from '../draft-edit.ts';
import { mayEditSchedule } from '../policy.ts';
import type { SchedulingTx } from '../ports.ts';
import type { DraftChange } from '../rules/schedule-types.ts';
import { seasonArchivedForSchedule } from '../archived-season.ts';

export type MoveDraftGamesError = DraftEditError | GameRefused;

/**
 * A game ticked is no longer scheduled (postponed, cancelled or played since the page was
 * read), or the place a move gives it is not there (step 2.237 fix 1): the whole move is
 * refused, naming the game.
 */
type GameRefused = {
  readonly code: 'game-not-scheduled' | 'game-venue-gone' | 'game-court-gone';
  readonly gameId: string;
};

/** The most games one save moves: more than a season of 60 teams plays twice over. */
export const maxGamesMovedAtOnce = 1000;

const move = z.object({
  gameId: z.uuid(),
  roundId: z.uuid().nullable(),
  date: z.string().max(10),
  time: z.string().max(5).nullable(),
  venueId: z.uuid().nullable(),
  court: z.string().trim().min(1).max(100).nullable(),
});

export const moveDraftGames = defineCommand({
  name: 'scheduling.move_draft_games',
  permission: 'schedule.edit',
  refusedInArchivedSeason: seasonArchivedForSchedule,
  input: z.object({
    ...draftBasis,
    moves: z
      .array(move)
      .min(1)
      .max(maxGamesMovedAtOnce)
      .refine((all) => new Set(all.map((m) => m.gameId)).size === all.length, {
        message: 'Each game is moved once.',
      }),
  }),
  allowed: (context, input, tx: SchedulingTx) => mayEditSchedule(context, tx, input.seasonId),
  run: async ({ context, input, tx }): Promise<Result<DraftEditValue, MoveDraftGamesError>> => {
    const [head, ...rest] = input.moves.map(
      (m): DraftChange => ({
        kind: 'move-game',
        gameId: m.gameId,
        to: { roundId: m.roundId, date: m.date, time: m.time, venueId: m.venueId, court: m.court },
      }),
    );
    return editDraft<GameRefused>({
      context,
      tx,
      action: 'scheduling.move_draft_games',
      input,
      // min(1) above: there is always a first move.
      change: [head as DraftChange, ...rest],
      // A game no longer scheduled is not moved: moving it would make it scheduled again
      // (step 2.237 fix 1). A move that keeps a game's venue and court does not check them
      // again; any other place is checked once, however many games go to it.
      // The published status counts too: a game postponed after the draft moved it reads as
      // scheduled in the draft, which a move would carry to the next publish.
      check: async (sofar, published) => {
        const inDraft = new Map(sofar.games.map((g) => [g.id, g]));
        const statusNow = new Map(published.games.map((g) => [g.id, g.status]));
        const checked = new Set<string>();
        for (const m of input.moves) {
          const game = inDraft.get(m.gameId);
          // A game the draft does not hold is refused by the change itself (unknown-game).
          if (game === undefined) continue;
          if (
            game.status !== 'scheduled' ||
            (statusNow.get(m.gameId) ?? 'scheduled') !== 'scheduled'
          ) {
            return { code: 'game-not-scheduled' as const, gameId: m.gameId };
          }
          if (game.venueId === m.venueId && game.court === m.court) continue;
          const place = `${m.venueId ?? ''}~${m.court ?? ''}`;
          if (checked.has(place)) continue;
          checked.add(place);
          const refused = await checkSlotPlace(tx, m);
          if (refused?.code === 'unknown-venue') {
            return { code: 'game-venue-gone' as const, gameId: m.gameId };
          }
          if (refused?.code === 'unknown-court') {
            return { code: 'game-court-gone' as const, gameId: m.gameId };
          }
          if (refused !== undefined) return refused;
        }
        return undefined;
      },
    });
  },
});
