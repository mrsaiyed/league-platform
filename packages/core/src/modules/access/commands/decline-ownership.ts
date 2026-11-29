// The admin the owner offered the league to says no (O-7): the offer ends and nothing
// else changes. Only that admin, under the league row's lock (T-708); any other admin who
// asks (a screen left open) is told why nothing changed (T-714): `no-open-offer` or
// `not-the-named-admin`.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { mayAnswerOwnershipOffer } from '../ownership-rules.ts';
import type { OwnershipTx } from '../ports.ts';

export type DeclineOwnershipError = { readonly code: 'no-open-offer' | 'not-the-named-admin' };

export const declineOwnership = defineCommand({
  name: 'access.decline_ownership',
  permission: 'signed-in',
  input: z.object({}),
  allowed: (context, _input, tx: OwnershipTx) => mayAnswerOwnershipOffer(context, tx),
  run: async ({ context, tx }): Promise<Result<{ leagueId: string }, DeclineOwnershipError>> => {
    const accountId = context.accountId;
    if (accountId === null) throw new Error('access.decline_ownership: nobody is signed in.');
    // The locks in the one order (T-719): the account rows (lockAccounts), then the league row.
    await tx.ownership.lockAccounts();
    const offer = (await tx.ownership.lockOwnership())?.offer ?? null;
    if (offer === null) return fail({ code: 'no-open-offer' });
    if (offer.toAccountId !== accountId) return fail({ code: 'not-the-named-admin' });
    if (!(await tx.ownership.endOwnershipOffer(accountId))) return fail({ code: 'no-open-offer' });
    await recordActivity(tx, context, {
      action: 'access.decline_ownership',
      target: { type: 'league', id: context.leagueId },
    });
    return ok({ leagueId: context.leagueId });
  },
});
