// The admin sends a player added at a scorer's table to the bin (P7 §5.2; S-45, T-45,
// step 2.71): a player added by mistake. Only one who still waits for review, and, as at
// the table, never one with a box score line in any game: their numbers stay with them,
// so the admin names or confirms them instead; nor while the game they were added at is
// not final, as a phone may still hold their taps (S-261). Their person goes to the bin when nothing
// else holds them, so they can be brought back. An archived season is read-only (O-12).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { entryInArchivedSeason } from '../archived-season.ts';
import { entryScope, mayChangeRosters } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';

export type BinTablePlayerError = {
  readonly code:
    | 'roster-entry-not-found'
    | 'not-to-review'
    | 'changed-since-read'
    | 'has-lines'
    | 'game-going';
};

export const binTablePlayer = defineCommand({
  name: 'teams.bin_table_player',
  permission: 'rosters.manage',
  refusedInArchivedSeason: entryInArchivedSeason,
  input: z.object({ rosterEntryId: z.uuid(), version: z.number().int().positive() }),
  allowed: async (context, input, tx: TeamsTx) =>
    mayChangeRosters(context, tx, await entryScope(tx, input.rosterEntryId)),
  run: async ({ context, input, tx }): Promise<Result<null, BinTablePlayerError>> => {
    const entry = await tx.teams.findTableEntry(input.rosterEntryId);
    if (entry === undefined) return fail({ code: 'roster-entry-not-found' });
    if (entry.addedAtGameId === null || !entry.needsReview) return fail({ code: 'not-to-review' });
    if (entry.version !== input.version) return fail({ code: 'changed-since-read' });
    const removed = await tx.teams.binTablePlayer(
      input.rosterEntryId,
      entry.personId,
      entry.addedAtGameId,
      entry.teamId,
    );
    if (removed === 'has-lines' || removed === 'game-going') return fail({ code: removed });
    if (removed === 'failed') throw new Error('teams.bin_table_player: the bin was not reached.');
    await recordActivity(tx, context, {
      action: 'teams.bin_table_player',
      target: { type: 'team', id: entry.teamId },
      details: { personId: entry.personId },
    });
    return ok(null);
  },
});
