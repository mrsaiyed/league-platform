// Removes an award the league gives (step 2.305). One that has been given, in any season,
// is refused with its reason: the awards given are a season's record, and are removed one
// by one first (Decided for you, S-306), so no season loses its awards by a slip. It is
// marked removed, not deleted, so a transfer run again does not bring it back.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';

export type RemoveAwardTypeError = {
  readonly code: 'award-type-not-found' | 'changed-since-read' | 'award-type-given';
};

export const removeAwardType = defineCommand({
  name: 'content.remove_award_type',
  permission: 'content.edit',
  input: z.object({ awardTypeId: z.uuid(), version: z.number().int().positive() }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({ context, input, tx }): Promise<Result<null, RemoveAwardTypeError>> => {
    const type = await tx.content.findAwardType(input.awardTypeId);
    if (type === undefined) return fail({ code: 'award-type-not-found' });
    if (type.version !== input.version) return fail({ code: 'changed-since-read' });
    if (await tx.content.awardTypeInUse(input.awardTypeId)) {
      return fail({ code: 'award-type-given' });
    }
    if (!(await tx.content.removeAwardType(input.awardTypeId, input.version))) {
      return fail({ code: 'changed-since-read' });
    }
    await recordActivity(tx, context, {
      action: 'content.remove_award_type',
      target: { type: 'award_type', id: input.awardTypeId },
      details: { name: type.name },
    });
    return ok(null);
  },
});
