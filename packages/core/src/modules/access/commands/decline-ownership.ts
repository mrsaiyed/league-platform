// The admin the owner offered the league to says no (O-7): the offer ends and nothing
// else changes. Only that admin, under the league row's lock (T-708).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { mayAnswerOwnershipOffer } from '../ownership-rules.ts';
import type { OwnershipTx } from '../ports.ts';

export type DeclineOwnershipError = { readonly code: 'no-open-offer' };

export const declineOwnership = defineCommand({
  name: 'access.decline_ownership',
  permission: 'signed-in',
  input: z.object({}),
  allowed: (context, _input, tx: OwnershipTx) => mayAnswerOwnershipOffer(context, tx),
  run: async ({ context, tx }): Promise<Result<{ leagueId: string }, DeclineOwnershipError>> => {
    const accountId = context.accountId;
    if (accountId === null) throw new Error('access.decline_ownership: nobody is signed in.');
    if (!(await tx.ownership.endOwnershipOffer(accountId))) return fail({ code: 'no-open-offer' });
    await recordActivity(tx, context, {
      action: 'access.decline_ownership',
      target: { type: 'league', id: context.leagueId },
    });
    return ok({ leagueId: context.leagueId });
  },
});
