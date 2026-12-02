// Clears a kept note (step 2.282, fix 1, T-921): the old site's typed name that matched
// nobody, which may be a person's, removed from its award by an admin. The award stays,
// with no winner. Notes are not linked to any person, so erasing a person never reaches
// one: this is how an admin takes such a name away. Nothing of the name is written to the
// activity log. Allowed in an archived season on purpose (a name taken away is not a
// result changed); a read-only league refuses it (U-9).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';

export const clearAwardNote = defineCommand({
  name: 'content.clear_award_note',
  permission: 'content.edit',
  input: z.object({ awardId: z.uuid() }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({ context, input, tx }): Promise<Result<{ readonly cleared: boolean }, never>> => {
    // An award not there, of another league, or with no note answers the same: nothing done.
    const cleared = await tx.content.clearAwardNote(input.awardId);
    if (cleared) {
      await recordActivity(tx, context, {
        action: 'content.clear_award_note',
        target: { type: 'award', id: input.awardId },
        details: {},
      });
    }
    return ok({ cleared });
  },
});
