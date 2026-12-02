// Removes an award given (step 2.305), by hand or from the old site alike: it is gone from
// the season's page and the admin's list. It is marked removed, not deleted, so a transfer
// run again leaves an old site's award the admin removed as it is (as a removed sponsor is,
// T-935). Allowed in an archived season as giving is (S-305); a read-only league refuses it.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';

export type RemoveAwardError = { readonly code: 'award-not-found' | 'changed-since-read' };

export const removeAward = defineCommand({
  name: 'content.remove_award',
  permission: 'content.edit',
  input: z.object({ awardId: z.uuid(), version: z.number().int().positive() }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({ context, input, tx }): Promise<Result<null, RemoveAwardError>> => {
    const award = await tx.content.findAward(input.awardId);
    if (award === undefined) return fail({ code: 'award-not-found' });
    if (award.version !== input.version) return fail({ code: 'changed-since-read' });
    if (!(await tx.content.removeAward(input.awardId, input.version))) {
      return fail({ code: 'changed-since-read' });
    }
    await recordActivity(tx, context, {
      action: 'content.remove_award',
      target: { type: 'award', id: input.awardId },
      details: { seasonId: award.seasonId },
    });
    return ok(null);
  },
});
