// The admin's review of a player added at a scorer's table (P7 §5.2; S-6, S-44, S-45,
// step 2.71): give "#12" a name, confirm them, or both at once. Confirming ends the
// review: the season's unique-numbers rule applies (0015), so a number someone else on
// the team wears is refused, and the table may no longer rename or take them off (S-45).
// Only a player who still waits for review; the save names the version it started from
// (T-46). An archived season is read-only (O-12).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { entryInArchivedSeason } from '../archived-season.ts';
import { entryScope, mayChangeRosters } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';

export type ReviewTablePlayerError = {
  readonly code:
    | 'roster-entry-not-found'
    | 'not-to-review'
    | 'changed-since-read'
    | 'jersey-taken'
    | 'needs-name-or-number';
};

const namePart = z.string().trim().max(100);

export const reviewTablePlayer = defineCommand({
  name: 'teams.review_table_player',
  permission: 'rosters.manage',
  refusedInArchivedSeason: entryInArchivedSeason,
  input: z.object({
    rosterEntryId: z.uuid(),
    version: z.number().int().positive(),
    firstName: namePart.optional(),
    lastName: namePart.optional(),
    confirm: z.boolean(),
  }),
  allowed: async (context, input, tx: TeamsTx) =>
    mayChangeRosters(context, tx, await entryScope(tx, input.rosterEntryId)),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ version: number }, ReviewTablePlayerError>> => {
    const entry = await tx.teams.findTableEntry(input.rosterEntryId);
    if (entry === undefined) return fail({ code: 'roster-entry-not-found' });
    if (entry.addedAtGameId === null || !entry.needsReview) return fail({ code: 'not-to-review' });
    if (entry.version !== input.version) return fail({ code: 'changed-since-read' });
    const found = await tx.teams.findRosterEntry(input.rosterEntryId);
    const named = `${input.firstName ?? ''}${input.lastName ?? ''}`.trim() !== '';
    // S-34: a player is a number, a name, or both; a name may be given, never taken away.
    if ((input.firstName !== undefined || input.lastName !== undefined) && !named) {
      if (found?.jerseyNumber === null || found === undefined) {
        return fail({ code: 'needs-name-or-number' });
      }
    }
    const updated = await tx.teams.reviewTablePlayer(input.rosterEntryId, input.version, {
      ...(input.firstName === undefined ? {} : { firstName: input.firstName }),
      ...(input.lastName === undefined ? {} : { lastName: input.lastName }),
      confirm: input.confirm,
    });
    if (updated === 'jersey-taken') return fail({ code: 'jersey-taken' });
    if (updated === undefined) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'teams.review_table_player',
      target: { type: 'team', id: entry.teamId },
      details: { personId: entry.personId, named, confirmed: input.confirm },
    });
    return ok({ version: updated });
  },
});
