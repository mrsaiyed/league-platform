// Changes an award given (step 2.305): its winner, and its round for a weekly one, by hand
// or from the old site alike. A kept note goes with the change: the winner is now named.
// Allowed in an archived season as giving is (S-305); a read-only league refuses it (U-9).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';
import { awardWinnerInput, winnerProblem, type AwardWinnerError } from './award-winner.ts';

export type ChangeAwardError =
  | AwardWinnerError
  | { readonly code: 'award-not-found' | 'changed-since-read' | 'season-not-found' };

export const changeAward = defineCommand({
  name: 'content.change_award',
  permission: 'content.edit',
  input: z.object({
    awardId: z.uuid(),
    version: z.number().int().positive(),
    ...awardWinnerInput,
  }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly version: number }, ChangeAwardError>> => {
    const award = await tx.content.findAward(input.awardId);
    if (award === undefined) return fail({ code: 'award-not-found' });
    if (award.version !== input.version) return fail({ code: 'changed-since-read' });
    if (!(await tx.content.seasonThere(award.seasonId))) return fail({ code: 'season-not-found' });
    const problem = await winnerProblem(context, tx, award.seasonId, award.cadence, input);
    if (problem !== undefined) return fail(problem);
    const version = await tx.content.changeAward(input.awardId, input, input.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'content.change_award',
      target: { type: 'award', id: input.awardId },
      details: { seasonId: award.seasonId },
    });
    return ok({ version });
  },
});
