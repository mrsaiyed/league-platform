// The two-league harness's cases for handing a league over and leaving it (step 2.133
// part 3, O-7, R-17): the five commands, the read of the offer and the five queries of 0042's offer. Each is
// aimed at the target league (B) as it is arranged in B's own fence: its member made a
// league-wide admin, and for the answering cases the owner swapped with the member so
// that the run's account (B's owner) is the admin the open offer names. The control
// run, in B as B's owner, then does the real thing; every other run must leave B as it
// was. Arranged rows have fixed ids and times, so every run sees the same rows.
import {
  acceptOwnership,
  declineOwnership,
  leaveLeague,
  offerOwnership,
  readOwnershipOffer,
  withdrawOwnershipOffer,
} from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import {
  endOwnershipOffer,
  handOverLeague,
  lockLeagueOwnership,
  openOwnershipOffer,
  readLeagueOwnership,
} from '../queries/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import type { LeagueRecords } from './two-leagues.test-helper.ts';

const arrangedAt = '2026-11-01T00:00:00Z';

/** A league-wide admin grant for `accountId` in the target league, fixed id and time. */
async function adminGrant(inTarget: LeagueScope, id: string, accountId: string, by: string) {
  await sql`insert into role_grants
      (id, league_id, account_id, role, granted_by_account_id, created_at, updated_at)
    values (${id}, ${inTarget.leagueId}, ${accountId}, 'admin', ${by}, ${arrangedAt}, ${arrangedAt})`.execute(
    transactionOf(inTarget),
  );
}

/** The target's open offer to `toAccountId`, the owner staying an admin. */
async function openOffer(inTarget: LeagueScope, toAccountId: string) {
  await sql`update leagues
    set ownership_offered_to_account_id = ${toAccountId},
        ownership_offered_at = ${arrangedAt},
        ownership_offer_owner_stays_admin = true
    where id = ${inTarget.leagueId}`.execute(transactionOf(inTarget));
}

/** The target's member is a league-wide admin (the one the owner may offer to). */
const memberIsAdmin = (inTarget: LeagueScope, target: LeagueRecords) =>
  adminGrant(inTarget, '01900000-0000-7000-8000-00000000d701', target.memberId, target.ownerId);

/** The member is an admin and the owner's open offer names them. */
async function offeredToMember(inTarget: LeagueScope, target: LeagueRecords) {
  await memberIsAdmin(inTarget, target);
  await openOffer(inTarget, target.memberId);
}

/**
 * The member owns the target and the target's usual owner is a league-wide admin (the
 * run's account answers or leaves as an admin, not as the owner). The rows' triggers are
 * held while a case is arranged, so 0042's guard does not see this move.
 */
async function ownerIsAnAdmin(inTarget: LeagueScope, target: LeagueRecords) {
  await sql`update leagues set owner_account_id = ${target.memberId}
    where id = ${inTarget.leagueId}`.execute(transactionOf(inTarget));
  await adminGrant(
    inTarget,
    '01900000-0000-7000-8000-00000000d702',
    target.ownerId,
    target.memberId,
  );
}

/** As ownerIsAnAdmin, with the member's open offer naming the usual owner. */
async function offeredToOwner(inTarget: LeagueScope, target: LeagueRecords) {
  await ownerIsAnAdmin(inTarget, target);
  await openOffer(inTarget, target.ownerId);
}

registerCommandCase(offerOwnership, harnessTx, {
  name: "offer the scope's league to the target's admin member (O-7)",
  arrange: memberIsAdmin,
  input: (target) => ({ toAccountId: target.memberId, ownerStaysAdmin: true }),
});

registerCommandCase(withdrawOwnershipOffer, harnessTx, {
  name: "withdraw the scope's offer, the target's being open (O-7)",
  arrange: offeredToMember,
  input: () => ({}),
});

registerCommandCase(acceptOwnership, harnessTx, {
  name: "accept an offer of the scope's league, the target's naming the run's account (O-7)",
  arrange: offeredToOwner,
  input: () => ({}),
});

registerCommandCase(declineOwnership, harnessTx, {
  name: "decline an offer of the scope's league, the target's naming the run's account (O-7)",
  arrange: offeredToOwner,
  input: () => ({}),
});

registerCommandCase(leaveLeague, harnessTx, {
  name: "leave the scope's league, the run's account an admin of the target's (R-17)",
  arrange: ownerIsAnAdmin,
  input: () => ({}),
});

registerIsolationCase({
  subject: lockLeagueOwnership,
  name: "lock the scope's league row and read its owner and offer, the target's open",
  arrange: offeredToMember,
  run: (scope) => lockLeagueOwnership(scope),
});

registerIsolationCase({
  subject: readLeagueOwnership,
  name: "read the scope's league owner and offer plainly, the target's open",
  arrange: offeredToMember,
  run: (scope) => readLeagueOwnership(scope),
});

registerCommandCase(readOwnershipOffer, harnessTx, {
  name: "read the scope's open offer, the target's naming its admin member (O-7)",
  arrange: offeredToMember,
  input: () => ({}),
});

/**
 * The member of the run's own league (the editor who is not its owner): accounts are
 * shared by leagues, so an offer to the target's member made elsewhere would hang on a
 * row of the target's. With no league set there is none, and a made-up id is refused.
 */
async function ownMember(scope: LeagueScope): Promise<string> {
  const { rows } = await sql<{ account_id: string }>`
    select g.account_id from role_grants g join leagues l on l.id = g.league_id
    where g.league_id = ${scope.leagueId ?? null} and g.role = 'editor'
      and g.account_id <> l.owner_account_id
    order by g.created_at, g.id limit 1`.execute(transactionOf(scope));
  return rows[0]?.account_id ?? '01900000-0000-7000-8000-00000000d7ff';
}

registerIsolationCase({
  subject: openOwnershipOffer,
  name: "open an offer of the scope's league to its own member (the target's is the control's)",
  run: async (scope) => openOwnershipOffer(scope, await ownMember(scope), true),
});

registerIsolationCase({
  subject: endOwnershipOffer,
  name: "end the scope's offer to the target's member, the target's being open",
  arrange: offeredToMember,
  run: (scope, target) => endOwnershipOffer(scope, target.memberId),
});

registerIsolationCase({
  subject: handOverLeague,
  name: "hand the scope's league from the target's owner to its offered admin member",
  arrange: offeredToMember,
  run: (scope, target) => handOverLeague(scope, target.ownerId, target.memberId),
});
