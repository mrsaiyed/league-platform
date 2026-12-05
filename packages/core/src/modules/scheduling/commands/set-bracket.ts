// Lays out a season's playoff bracket by hand, or changes it (step 2.304, S-4 "custom"
// first, P7 §4.5): the whole layout is sent and saved at once, each slot by its round and
// place, each side a team of the season, a seed of the standings, the winner of an earlier
// slot, or open, and the slot's game once there is one. Nothing about who won is saved:
// the bracket is filled when it is read (T-943, S-303). An empty layout takes the bracket
// away. Needs `schedule.publish` at the season's program; not in an archived season (O-12)
// nor while the league is archived or suspended; logged (A-6).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../../access/index.ts';
import { seasonArchivedForSchedule } from '../archived-season.ts';
import {
  bracketProblems,
  placedToSlots,
  type BracketProblem,
  type PlacedSlot,
} from '../bracket.ts';
import { mayPublishSchedule } from '../policy.ts';
import type { SchedulingTx } from '../ports.ts';

export type SetBracketError =
  | { readonly code: 'season-not-found' }
  /** The layout feeds a slot from itself or a later round, or holds a place or game twice. */
  | { readonly code: 'bracket-unsound'; readonly problems: readonly BracketProblem[] }
  | { readonly code: 'team-not-in-season'; readonly teamId: string }
  | { readonly code: 'game-not-in-season'; readonly gameId: string };

export type BracketSet = { readonly slots: number };

const round = z.number().int().min(1).max(6);
const position = z.number().int().min(1).max(32);
const side = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('team'), teamId: z.uuid() }),
  z.object({ kind: z.literal('seed'), seed: z.number().int().min(1).max(64) }),
  z.object({ kind: z.literal('winner'), round, position }),
  z.object({ kind: z.literal('open') }),
]);

export const setBracket = defineCommand({
  name: 'scheduling.set_bracket',
  permission: 'schedule.publish',
  refusedInArchivedSeason: seasonArchivedForSchedule,
  input: z.object({
    seasonId: z.uuid(),
    slots: z
      .array(z.object({ round, position, home: side, away: side, gameId: z.uuid().nullable() }))
      .max(63),
  }),
  allowed: (context, input, tx: SchedulingTx) => mayPublishSchedule(context, tx, input.seasonId),
  run: async ({ context, input, tx }): Promise<Result<BracketSet, SetBracketError>> => {
    if ((await tx.scheduling.findSeason(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const slots: PlacedSlot[] = [...input.slots].sort(
      (a, b) => a.round - b.round || a.position - b.position,
    );
    const problems = bracketProblems(placedToSlots(slots));
    if (problems.length > 0) return fail({ code: 'bracket-unsound', problems });
    const teamIds = [
      ...new Set(
        slots
          .flatMap((s) => [s.home, s.away])
          .flatMap((s) => (s.kind === 'team' ? [s.teamId] : [])),
      ),
    ];
    const ofSeason = new Set(await tx.scheduling.teamsOfSeason(input.seasonId, teamIds));
    const stranger = teamIds.find((t) => !ofSeason.has(t));
    if (stranger !== undefined) return fail({ code: 'team-not-in-season', teamId: stranger });
    const gameIds = slots.flatMap((s) => (s.gameId === null ? [] : [s.gameId]));
    const found = new Set(
      (await tx.scheduling.bracketGames(input.seasonId, gameIds)).map((g) => g.id),
    );
    const missing = gameIds.find((g) => !found.has(g));
    if (missing !== undefined) return fail({ code: 'game-not-in-season', gameId: missing });
    await tx.scheduling.replaceBracket(input.seasonId, slots);
    await recordActivity(tx, context, {
      action: 'scheduling.set_bracket',
      target: { type: 'season', id: input.seasonId },
      details: { slots: slots.length },
    });
    return ok({ slots: slots.length });
  },
});
