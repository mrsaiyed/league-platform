// The league's open offer to hand it over (O-7, step 2.133 part 3), read for the screens:
// a plain read, never the commands' lock (T-708), so drawing a page never holds the league
// row. Anyone signed in here may ask, and is told only what is theirs: the owner sees the
// open offer and whom it names; the admin it names sees that it is to them; everyone else
// is told there is none, so an offer is never shown to someone it is not about.
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { isSignedInHere } from '../policy.ts';
import type { OwnershipNow, OwnershipTx } from '../ports.ts';

export type OwnershipOfferShown = {
  /** Whether the person asking owns the league. */
  readonly isOwner: boolean;
  /** The open offer, shown only to the owner and to the admin it names; else null. */
  readonly offer: OwnershipNow['offer'];
};

export const readOwnershipOffer = defineCommand({
  name: 'access.read_ownership_offer',
  permission: 'signed-in',
  input: z.object({}),
  allowed: (context, _input, tx: OwnershipTx) => isSignedInHere(context, tx),
  run: async ({ context, tx }): Promise<Result<OwnershipOfferShown, never>> => {
    const now = await tx.ownership.readOwnership();
    const isOwner = now !== undefined && now.ownerAccountId === context.accountId;
    const offer = now?.offer ?? null;
    const theirs = offer !== null && (isOwner || offer.toAccountId === context.accountId);
    return ok({ isOwner, offer: theirs ? offer : null });
  },
});
