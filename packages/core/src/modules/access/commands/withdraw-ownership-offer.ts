// The owner withdraws their open offer to hand the league over (O-7): nothing changes but
// the offer's ending. Checked under the league row's lock, so a withdrawal and an accept
// of the same offer cannot both happen (T-708). Any admin of the whole league may ask; the
// command then says plainly why nothing changed (T-714): `not-the-owner` (the league was
// handed over meanwhile) or `no-open-offer` (it was accepted, declined or withdrawn).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { isLeagueAdminHere } from '../ownership-rules.ts';
import type { OwnershipTx } from '../ports.ts';

export type WithdrawOwnershipOfferError = { readonly code: 'not-the-owner' | 'no-open-offer' };

export const withdrawOwnershipOffer = defineCommand({
  name: 'access.withdraw_ownership_offer',
  permission: 'signed-in',
  input: z.object({}),
  allowed: (context, _input, tx: OwnershipTx) => isLeagueAdminHere(context, tx),
  run: async ({
    context,
    tx,
  }): Promise<Result<{ toAccountId: string }, WithdrawOwnershipOfferError>> => {
    // The locks in the one order (T-719): the account rows (lockAccounts), then the league row.
    await tx.ownership.lockAccounts();
    const now = await tx.ownership.lockOwnership();
    if (now === undefined || now.ownerAccountId !== context.accountId) {
      return fail({ code: 'not-the-owner' });
    }
    const offer = now.offer;
    if (offer === null || !(await tx.ownership.endOwnershipOffer(offer.toAccountId))) {
      return fail({ code: 'no-open-offer' });
    }
    await recordActivity(tx, context, {
      action: 'access.withdraw_ownership_offer',
      target: { type: 'league', id: context.leagueId },
      details: { toAccountId: offer.toAccountId },
    });
    return ok({ toAccountId: offer.toAccountId });
  },
});
