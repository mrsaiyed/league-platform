// Renames an award the league gives (step 2.282): the transfer names each in the old
// site's words, and the admin changes them to the league's own.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';

export type RenameAwardTypeError = {
  readonly code: 'award-type-not-found' | 'changed-since-read';
};

export const awardTypeNameMax = 80;

export const renameAwardType = defineCommand({
  name: 'content.rename_award_type',
  permission: 'content.edit',
  input: z.object({
    awardTypeId: z.uuid(),
    name: z.string().trim().min(1).max(awardTypeNameMax),
    version: z.number().int().positive(),
  }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly version: number }, RenameAwardTypeError>> => {
    const type = await tx.content.findAwardType(input.awardTypeId);
    if (type === undefined) return fail({ code: 'award-type-not-found' });
    if (type.version !== input.version) return fail({ code: 'changed-since-read' });
    if (type.name === input.name) return ok({ version: type.version });
    const version = await tx.content.renameAwardType(input.awardTypeId, input.name, input.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'content.rename_award_type',
      target: { type: 'award_type', id: input.awardTypeId },
      details: { name: input.name },
    });
    return ok({ version });
  },
});
