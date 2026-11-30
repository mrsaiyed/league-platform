// leaveLeague on a stand-in store (step 2.133 part 3, R-17): my grants end, an offer to
// me ends, my open invitations are cancelled; the owner cannot leave.
import { describe, expect, it } from 'vitest';
import {
  adminId,
  grantOf,
  memoryAccess,
  ownerId,
  strangerId,
} from '../memory-access.test-helper.ts';
import { invite } from './invite.ts';
import { leaveLeague } from './leave-league.ts';

describe('leaveLeague', () => {
  it('refuses the owner, changing nothing', async () => {
    const { db, deps, as } = memoryAccess();
    expect(await leaveLeague(as(ownerId), {}, deps)).toMatchObject({
      error: { code: 'owner-cannot-leave' },
    });
    expect(db.state.ownerId).toBe(ownerId);
    expect(db.state.activity).toEqual([]);
  });

  it('ends every grant of mine, an offer to me and my open invitations, and logs it', async () => {
    const { db, deps, as } = memoryAccess({
      grants: [grantOf(adminId, 'admin'), grantOf(adminId, 'scheduler')],
      offer: { toAccountId: adminId, ownerStaysAdmin: true },
    });
    const sent = await invite(
      as(adminId),
      { email: 'made-up@example.test', role: 'editor', scope: { type: 'league' } },
      deps,
    );
    expect(sent).toMatchObject({ ok: true });
    expect(await leaveLeague(as(adminId), {}, deps)).toMatchObject({
      ok: true,
      value: { endedGrants: 2, cancelledInvitations: 1, endedOffer: true },
    });
    expect(db.state.grants.filter((g) => g.revokedAt === null)).toEqual([]);
    expect(db.state.offer).toBeNull();
    expect(db.state.ownerId).toBe(ownerId);
    expect(db.state.activity.map((entry) => entry.action)).toEqual([
      'access.invite',
      'access.leave_league',
    ]);
  });

  it('changes and logs nothing for someone with nothing to leave', async () => {
    const { db, deps, as } = memoryAccess();
    expect(await leaveLeague(as(strangerId), {}, deps)).toMatchObject({
      ok: true,
      value: { endedGrants: 0, cancelledInvitations: 0, endedOffer: false },
    });
    expect(db.state.activity).toEqual([]);
    expect(await leaveLeague(as(null), {}, deps)).toMatchObject({ error: { code: 'not-allowed' } });
  });

  it('takes a scorer off their games and gives up their scoring lease; others keep theirs (T-716)', async () => {
    const { db, deps, as } = memoryAccess({
      grants: [grantOf(adminId, 'admin'), grantOf(strangerId, 'scorekeeper')],
      assignments: [strangerId, adminId, strangerId],
      leases: [strangerId, adminId],
    });
    expect(await leaveLeague(as(strangerId), {}, deps)).toMatchObject({
      ok: true,
      value: { endedGrants: 1, endedAssignments: 2, endedLeases: 1 },
    });
    expect(db.state.assignments).toEqual([adminId]);
    expect(db.state.leases).toEqual([adminId]);
    expect(db.state.activity.at(-1)).toMatchObject({
      action: 'access.leave_league',
      details: { endedAssignments: 2, endedLeases: 1 },
    });
  });
});
