// The owner offers the league to another admin, who must accept (O-7, step 2.133 part 3).
// Until it is accepted nothing changes; the owner can withdraw it. A league has at most
// one open offer (0042); the owner chooses whether they stay an admin once it is accepted
// (S-185, staying is the default). Asking for the password again is the server's (T-70).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { isLeagueAdmin } from '../ownership-rules.ts';
import { hasPermission } from '../policy.ts';
import type { OwnershipTx } from '../ports.ts';

export type OfferOwnershipError = {
  readonly code: 'not-allowed' | 'offer-open' | 'not-an-admin';
};

export const offerOwnership = defineCommand({
  name: 'access.offer_ownership',
  permission: 'league.transfer_ownership',
  input: z.object({
    toAccountId: z.uuid().transform((id) => id.toLowerCase()),
    ownerStaysAdmin: z.boolean().default(true),
  }),
  allowed: (context, _input, tx: OwnershipTx) =>
    hasPermission(context, tx, 'league.transfer_ownership'),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ toAccountId: string }, OfferOwnershipError>> => {
    // The locks in the one order (T-719): the account rows (lockAccounts), then the league row.
    await tx.ownership.lockAccounts();
    const now = await tx.ownership.lockOwnership();
    // Checked again under the lock: an accept may have moved the owner meanwhile.
    if (now === undefined || now.ownerAccountId !== context.accountId) {
      return fail({ code: 'not-allowed' });
    }
    if (now.offer !== null) return fail({ code: 'offer-open' });
    if (input.toAccountId === now.ownerAccountId || !(await isLeagueAdmin(tx, input.toAccountId))) {
      return fail({ code: 'not-an-admin' });
    }
    if (!(await tx.ownership.offerOwnership(input.toAccountId, input.ownerStaysAdmin))) {
      return fail({ code: 'offer-open' });
    }
    await recordActivity(tx, context, {
      action: 'access.offer_ownership',
      target: { type: 'league', id: context.leagueId },
      details: { toAccountId: input.toAccountId, ownerStaysAdmin: input.ownerStaysAdmin },
    });
    return ok({ toAccountId: input.toAccountId });
  },
});
