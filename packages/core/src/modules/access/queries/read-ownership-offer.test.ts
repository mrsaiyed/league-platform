import { describe, expect, it } from 'vitest';
import { adminId, memoryAccess, ownerId, strangerId } from '../memory-access.test-helper.ts';
import { readOwnershipOffer } from './read-ownership-offer.ts';

const offer = { toAccountId: adminId, ownerStaysAdmin: false };
const shown = { ...offer, offeredAt: '2026-11-29T12:00:00.000Z' };

describe('readOwnershipOffer', () => {
  it('shows the owner the open offer and whom it names', async () => {
    const { deps, as } = memoryAccess({ offer });
    expect(await readOwnershipOffer(as(ownerId), {}, deps)).toEqual({
      ok: true,
      value: { isOwner: true, offer: shown },
    });
  });

  it('shows the admin it names that it is to them', async () => {
    const { deps, as } = memoryAccess({ offer });
    expect(await readOwnershipOffer(as(adminId), {}, deps)).toEqual({
      ok: true,
      value: { isOwner: false, offer: shown },
    });
  });

  it('tells anyone else signed in here there is none', async () => {
    const { deps, as } = memoryAccess({ offer, grants: [] });
    expect(await readOwnershipOffer(as(strangerId), {}, deps)).toEqual({
      ok: true,
      value: { isOwner: false, offer: null },
    });
  });

  it('says none is open when none is', async () => {
    const { deps, as } = memoryAccess();
    expect(await readOwnershipOffer(as(ownerId), {}, deps)).toEqual({
      ok: true,
      value: { isOwner: true, offer: null },
    });
  });

  it('takes no lock: it reads with the plain read', async () => {
    const { deps, as } = memoryAccess({ offer });
    let locked = 0;
    const counted: typeof deps = {
      ...deps,
      transaction: (context, work) =>
        deps.transaction(context, (tx) =>
          work({
            ...tx,
            ownership: {
              ...tx.ownership,
              lockOwnership: async () => {
                locked += 1;
                return tx.ownership.lockOwnership();
              },
            },
          }),
        ),
    };
    await readOwnershipOffer(as(ownerId), {}, counted);
    expect(locked).toBe(0);
  });
});
