// The owner withdraws their open offer to hand the league over (O-7): nothing changes but
// the offer's ending. Checked under the league row's lock, so a withdrawal and an accept
// of the same offer cannot both happen (T-708).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { hasPermission } from '../policy.ts';
import type { OwnershipTx } from '../ports.ts';

export type WithdrawOwnershipOfferError = { readonly code: 'not-allowed' | 'no-open-offer' };

export const withdrawOwnershipOffer = defineCommand({
  name: 'access.withdraw_ownership_offer',
  permission: 'league.transfer_ownership',
  input: z.object({}),
  allowed: (context, _input, tx: OwnershipTx) =>
    hasPermission(context, tx, 'league.transfer_ownership'),
  run: async ({
    context,
    tx,
  }): Promise<Result<{ toAccountId: string }, WithdrawOwnershipOfferError>> => {
    const now = await tx.ownership.lockOwnership();
    if (now === undefined || now.ownerAccountId !== context.accountId) {
      return fail({ code: 'not-allowed' });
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
