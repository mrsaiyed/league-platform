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

export type MoveDraftGamesError = DraftEditError;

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
    return editDraft({
      context,
      tx,
      action: 'scheduling.move_draft_games',
      input,
      // min(1) above: there is always a first move.
      change: [head as DraftChange, ...rest],
      // Each place named is checked once, however many games go to it.
      check: async () => {
        const places = new Map(input.moves.map((m) => [`${m.venueId ?? ''}~${m.court ?? ''}`, m]));
        for (const place of places.values()) {
          const refused = await checkSlotPlace(tx, place);
          if (refused !== undefined) return refused;
        }
        return undefined;
      },
    });
  },
});
