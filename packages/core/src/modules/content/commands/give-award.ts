// Gives an award by hand (step 2.305): Admin → Awards, any award the league gives, weekly
// or season, to a person or a team of the season. An award changes no result, so it is
// allowed in an archived season, as the transfer's are (T-921): a finished season is when a
// champion is named (Decided for you, S-305); a read-only league refuses it (U-9).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';
import { awardWinnerInput, winnerProblem, type AwardWinnerError } from './award-winner.ts';

export type GiveAwardError =
  | AwardWinnerError
  | { readonly code: 'season-not-found' | 'award-type-not-found' };

export const giveAward = defineCommand({
  name: 'content.give_award',
  permission: 'content.edit',
  input: z.object({ seasonId: z.uuid(), awardTypeId: z.uuid(), ...awardWinnerInput }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly awardId: string }, GiveAwardError>> => {
    if (!(await tx.content.seasonThere(input.seasonId))) return fail({ code: 'season-not-found' });
    const type = await tx.content.findAwardType(input.awardTypeId);
    if (type === undefined) return fail({ code: 'award-type-not-found' });
    const problem = await winnerProblem(context, tx, input.seasonId, type.cadence, input);
    if (problem !== undefined) return fail(problem);
    const awardId = await tx.content.giveAward(input);
    await recordActivity(tx, context, {
      action: 'content.give_award',
      target: { type: 'award', id: awardId },
      details: { seasonId: input.seasonId, awardTypeId: input.awardTypeId },
    });
    return ok({ awardId });
  },
});
