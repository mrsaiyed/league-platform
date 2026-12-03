// Adds an award the league gives (step 2.305): its name in the league's words, given each
// round or once a season, last in the league's order. A league's awards change no result, so
// a read-only league refuses it (U-9) and nothing else does.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';
import { awardTypeNameMax } from './rename-award-type.ts';

export type AddAwardTypeError = { readonly code: 'too-many-award-types' };

/** The most awards one league gives: a handful in practice, a bound for the lists. */
export const awardTypesMax = 50;

export const addAwardType = defineCommand({
  name: 'content.add_award_type',
  permission: 'content.edit',
  input: z.object({
    name: z.string().trim().min(1).max(awardTypeNameMax),
    cadence: z.enum(['round', 'season']),
  }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly awardTypeId: string }, AddAwardTypeError>> => {
    if ((await tx.content.listAwardTypes()).length >= awardTypesMax) {
      return fail({ code: 'too-many-award-types' });
    }
    const awardTypeId = await tx.content.addAwardType(input);
    await recordActivity(tx, context, {
      action: 'content.add_award_type',
      target: { type: 'award_type', id: awardTypeId },
      details: { name: input.name, cadence: input.cadence },
    });
    return ok({ awardTypeId });
  },
});
