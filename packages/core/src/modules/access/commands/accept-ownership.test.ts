// acceptOwnership and declineOwnership on a stand-in store (step 2.133 part 3, O-7, S-185).
import { describe, expect, it } from 'vitest';
import {
  adminId,
  grantOf,
  memoryAccess,
  ownerId,
  strangerId,
} from '../memory-access.test-helper.ts';
import { acceptOwnership } from './accept-ownership.ts';
import { declineOwnership } from './decline-ownership.ts';

const otherAdminId = '01900000-0000-7000-8000-0000000000a5';

function offered(ownerStaysAdmin: boolean) {
  return memoryAccess({
    grants: [grantOf(adminId, 'admin'), grantOf(otherAdminId, 'admin')],
    offer: { toAccountId: adminId, ownerStaysAdmin },
  });
}

const activeOf = (
  grants: readonly { accountId: string; role: string; revokedAt: string | null }[],
  who: string,
) => grants.filter((g) => g.accountId === who && g.revokedAt === null).map((g) => g.role);

describe('acceptOwnership', () => {
  it('lets only the named admin accept; the old owner stays an admin by their choice', async () => {
    const { db, deps, as } = offered(true);
    for (const who of [strangerId, null]) {
      expect(await acceptOwnership(as(who), {}, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
    }
    // The owner and another admin are told it is not theirs to answer (T-714).
    for (const who of [ownerId, otherAdminId]) {
      expect(await acceptOwnership(as(who), {}, deps)).toMatchObject({
        error: { code: 'not-the-named-admin' },
      });
    }
    expect(db.state.ownerId).toBe(ownerId);
    expect(await acceptOwnership(as(adminId), {}, deps)).toMatchObject({
      ok: true,
      value: { fromAccountId: ownerId },
    });
    expect(db.state.ownerId).toBe(adminId);
    expect(db.state.offer).toBeNull();
    expect(activeOf(db.state.grants, adminId)).toEqual([]);
    expect(activeOf(db.state.grants, ownerId)).toEqual(['admin']);
    expect(db.state.activity.map((entry) => entry.action)).toEqual(['access.accept_ownership']);
    // A second click (a page left open) is told the offer is no longer open (T-714).
    expect(await acceptOwnership(as(adminId), {}, deps)).toMatchObject({
      error: { code: 'no-open-offer' },
    });
  });

  it('leaves the old owner with nothing when they chose not to stay', async () => {
    const { db, deps, as } = offered(false);
    expect(await acceptOwnership(as(adminId), {}, deps)).toMatchObject({ ok: true });
    expect(db.state.ownerId).toBe(adminId);
    expect(activeOf(db.state.grants, ownerId)).toEqual([]);
  });

  it('refuses an admin whose access was removed after the offer, changing nothing', async () => {
    const { db, deps, as } = offered(true);
    db.state.grants = db.state.grants.map((g) =>
      g.accountId === adminId ? { ...g, revokedAt: 'then' } : g,
    );
    // No longer in the league at all: refused, and the offer reads as gone (T-715).
    expect(await acceptOwnership(as(adminId), {}, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    expect(db.state.ownerId).toBe(ownerId);
  });
});

describe('declineOwnership', () => {
  it('lets only the named admin decline; the owner and the grants do not change', async () => {
    const { db, deps, as } = offered(true);
    expect(await declineOwnership(as(strangerId), {}, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    for (const who of [ownerId, otherAdminId]) {
      expect(await declineOwnership(as(who), {}, deps)).toMatchObject({
        error: { code: 'not-the-named-admin' },
      });
    }
    expect(await declineOwnership(as(adminId), {}, deps)).toMatchObject({ ok: true });
    expect(db.state.offer).toBeNull();
    expect(db.state.ownerId).toBe(ownerId);
    expect(activeOf(db.state.grants, adminId)).toEqual(['admin']);
    expect(db.state.activity.map((entry) => entry.action)).toEqual(['access.decline_ownership']);
    expect(await declineOwnership(as(adminId), {}, deps)).toMatchObject({
      error: { code: 'no-open-offer' },
    });
  });
});
