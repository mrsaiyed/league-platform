// The admin the owner offered the league to accepts it (O-7, step 2.133 part 3): in one
// transaction, under the league row's lock (T-708), they become its one owner; their own
// admin grants over the whole league end (the owner holds everything, and a grant left
// behind would outlive a later hand-over); and the old owner is given an admin grant over
// the whole league unless they chose on the offer not to stay (S-185). The database moves
// the owner only to the league-wide admin the open offer names (0042's trigger, T-707).
// Asking for the password again is the server's (T-70).
//
// The locks, always in this order, erase_account's (T-713, T-719): first the account rows
// (lockAccounts: the accepting account's and the owner's, `for key share` in id order,
// the rows erase_account locks `for update`), the owner read without a lock; then the
// league row (lockOwnership), its owner checked to be the one whose row is locked; only
// then the account's grants are read and the old owner's admin grant is made (which
// key-shares their row). An erasure of either account not yet committed finishes first
// (the acceptor's grants are then read as ended); one begun later waits, and finds the
// account owns a league.
// Any admin of the whole league may ask (a screen left open); the command answers why
// nothing changed (T-714): `no-open-offer` or `not-the-named-admin`.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { roleGranted, roleRevoked } from '../events.ts';
import { leagueAdminGrants, mayAnswerOwnershipOffer } from '../ownership-rules.ts';
import type { OwnershipTx } from '../ports.ts';

export type AcceptOwnershipError = {
  readonly code: 'no-open-offer' | 'not-the-named-admin' | 'not-an-admin';
};

export type AcceptedOwnership = {
  readonly fromAccountId: string;
  /** The old owner's new admin grant, or null when they chose not to stay. */
  readonly formerOwnerGrantId: string | null;
};

export const acceptOwnership = defineCommand({
  name: 'access.accept_ownership',
  permission: 'signed-in',
  input: z.object({}),
  allowed: (context, _input, tx: OwnershipTx) => mayAnswerOwnershipOffer(context, tx),
  run: async ({ context, tx, emit }): Promise<Result<AcceptedOwnership, AcceptOwnershipError>> => {
    const accountId = context.accountId;
    if (accountId === null) throw new Error('access.accept_ownership: nobody is signed in.');
    const lockedOwner = await tx.ownership.lockAccounts();
    const now = await tx.ownership.lockOwnership();
    const offer = now?.offer;
    // An owner moved since their row was locked: the offer it held was taken up meanwhile.
    if (now === undefined || now.ownerAccountId !== lockedOwner) {
      return fail({ code: 'no-open-offer' });
    }
    if (offer === undefined || offer === null) return fail({ code: 'no-open-offer' });
    if (offer.toAccountId !== accountId) return fail({ code: 'not-the-named-admin' });
    const own = leagueAdminGrants(await tx.access.activeGrantsOf(accountId));
    // An admin whose access was removed since the offer was made cannot take it up.
    if (own.length === 0) return fail({ code: 'not-an-admin' });
    const from = now.ownerAccountId;
    if (!(await tx.ownership.handOver(from, accountId))) return fail({ code: 'no-open-offer' });
    for (const grant of own) {
      if (await tx.access.revokeGrant(grant.id, accountId)) {
        emit({ type: roleRevoked, leagueId: context.leagueId, grantId: grant.id });
      }
    }
    let formerOwnerGrantId: string | null = null;
    if (offer.ownerStaysAdmin) {
      const made = await tx.access.createGrant({
        accountId: from,
        role: 'admin',
        scope: { type: 'league' },
        grantedByAccountId: from,
      });
      if (made !== 'already-held') {
        formerOwnerGrantId = made.id;
        emit({ type: roleGranted, leagueId: context.leagueId, grantId: made.id });
      }
    }
    await recordActivity(tx, context, {
      action: 'access.accept_ownership',
      target: { type: 'league', id: context.leagueId },
      details: { fromAccountId: from, ownerStaysAdmin: offer.ownerStaysAdmin },
    });
    return ok({ fromAccountId: from, formerOwnerGrantId });
  },
});
