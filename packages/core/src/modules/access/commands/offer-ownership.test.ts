// offerOwnership and withdrawOwnershipOffer on a stand-in store (step 2.133 part 3, O-7).
// The database's part (the lock, the trigger, two leagues) is in packages/database.
import { describe, expect, it } from 'vitest';
import {
  adminId,
  grantOf,
  memoryAccess,
  ownerId,
  strangerId,
} from '../memory-access.test-helper.ts';
import { offerOwnership } from './offer-ownership.ts';
import { withdrawOwnershipOffer } from './withdraw-ownership-offer.ts';

const registrarId = '01900000-0000-7000-8000-0000000000a4';

describe('offerOwnership', () => {
  it('lets the owner only offer, to an admin of the whole league, one offer at a time', async () => {
    const { db, deps, as } = memoryAccess({
      grants: [grantOf(adminId, 'admin'), grantOf(registrarId, 'registrar')],
    });
    for (const who of [adminId, registrarId, strangerId, null]) {
      expect(await offerOwnership(as(who), { toAccountId: adminId }, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
    }
    for (const to of [registrarId, strangerId, ownerId]) {
      expect(await offerOwnership(as(ownerId), { toAccountId: to }, deps)).toMatchObject({
        error: { code: 'not-an-admin' },
      });
    }
    expect(db.state.offer).toBeNull();
    expect(await offerOwnership(as(ownerId), { toAccountId: adminId }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.offer).toEqual({ toAccountId: adminId, ownerStaysAdmin: true });
    expect(await offerOwnership(as(ownerId), { toAccountId: adminId }, deps)).toMatchObject({
      error: { code: 'offer-open' },
    });
    expect(db.state.ownerId).toBe(ownerId);
    expect(db.state.activity.map((entry) => entry.action)).toEqual(['access.offer_ownership']);
  });

  it('lets the owner withdraw the offer, and no one else', async () => {
    const { db, deps, as } = memoryAccess({
      offer: { toAccountId: adminId, ownerStaysAdmin: false },
    });
    for (const who of [strangerId, null]) {
      expect(await withdrawOwnershipOffer(as(who), {}, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
    }
    // Another admin (a screen left open after a hand-over) is told why, not refused (T-714).
    expect(await withdrawOwnershipOffer(as(adminId), {}, deps)).toMatchObject({
      error: { code: 'not-the-owner' },
    });
    expect(db.state.offer).not.toBeNull();
    expect(await withdrawOwnershipOffer(as(ownerId), {}, deps)).toMatchObject({ ok: true });
    expect(db.state.offer).toBeNull();
    expect(await withdrawOwnershipOffer(as(ownerId), {}, deps)).toMatchObject({
      error: { code: 'no-open-offer' },
    });
    expect(db.state.activity.map((entry) => entry.action)).toEqual([
      'access.withdraw_ownership_offer',
    ]);
  });

  it('reads an offer to someone no longer an admin as none, and lets a new one replace it (T-715)', async () => {
    const { db, deps, as } = memoryAccess({
      grants: [grantOf(adminId, 'admin'), grantOf(registrarId, 'admin')],
      offer: { toAccountId: adminId, ownerStaysAdmin: true },
    });
    db.state.grants = db.state.grants.map((g) =>
      g.accountId === adminId ? { ...g, revokedAt: 'then' } : g,
    );
    expect(await withdrawOwnershipOffer(as(ownerId), {}, deps)).toMatchObject({
      error: { code: 'no-open-offer' },
    });
    expect(await offerOwnership(as(ownerId), { toAccountId: registrarId }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.offer).toMatchObject({ toAccountId: registrarId });
  });
});
