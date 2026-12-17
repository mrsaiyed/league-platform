// Divisions suggested by distance, for Season → Divisions (step 2.358; P7 §2.1, S-407, S-417;
// T-1095, T-1138). It changes nothing, but runs in the same shape as a command (record 014),
// and only for those who may manage the season's divisions (`divisions.manage` at its
// program), as the divisions check: points and miles are staff only (S-405). It works on one
// level whose divisions have none under them: the season's top divisions (teams in no
// division with them), or the children of one division. The admin's pins and hand moves
// come with the question; the same question always gets the same answer.
import { z } from 'zod';
import { hasPermission } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { lookupSetting, travelLongTripMiles } from '../../leagues/index.ts';
import { suggestDivisionsFor, type DivisionsSuggested } from '../division-suggestion.ts';
import { readLevel, type DivisionMoveTx } from '../division-level.ts';
import { seasonScope } from '../policy.ts';

export type SuggestDivisionsError = {
  readonly code: 'season-not-found' | 'division-not-found' | 'level-has-subdivisions';
};

const placedByHand = z
  .array(z.object({ teamId: z.uuid(), key: z.string().min(1).max(64) }))
  .max(400);

export const suggestDivisions = defineCommand({
  name: 'teams.suggest_divisions',
  permission: 'divisions.manage',
  input: z.object({
    seasonId: z.uuid(),
    /** The level: null for the season's top divisions, or the division they sit under. */
    parentDivisionId: z.uuid().nullable().default(null),
    count: z.number().int().min(2).max(200),
    evenSizes: z.boolean(),
    arrangement: z.number().int().min(0).max(10_000).default(0),
    pins: placedByHand.default([]),
    moves: placedByHand.default([]),
  }),
  allowed: async (context, input, tx: DivisionMoveTx) =>
    hasPermission(context, tx, 'divisions.manage', await seasonScope(tx, input.seasonId)),
  run: async ({ input, tx }): Promise<Result<DivisionsSuggested, SuggestDivisionsError>> => {
    const level = await readLevel(tx, input.seasonId, input.parentDivisionId);
    if (!level.ok) return fail({ code: level.code });
    const figure = lookupSetting(
      travelLongTripMiles,
      await tx.teams.leagueSettingRows(travelLongTripMiles.key),
    ).value;
    return ok(suggestDivisionsFor(level.divisions, level.teams, input, tx.travel, figure));
  },
});
