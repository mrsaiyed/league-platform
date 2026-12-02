import { describe, expect, it } from 'vitest';
import { removeSponsor } from './remove-sponsor.ts';
import { updateSponsor } from './update-sponsor.ts';
import {
  adminId,
  divisionId,
  otherDivisionId,
  sponsorIds,
  sponsorsWorld,
} from './sponsors.test-helper.ts';

const [first = '', second = ''] = sponsorIds;

describe('content.update_sponsor and content.remove_sponsor (step 2.283, T-935)', () => {
  it('renames a sponsor at the version read, and refuses a stale one', async () => {
    const w = sponsorsWorld();
    const input = {
      sponsorId: first,
      divisionId: null,
      tier: 'Title sponsor',
      name: 'Made-up Bank',
      link: null,
    };
    expect(await updateSponsor(w.as(adminId), { ...input, version: 1 }, w.deps)).toEqual({
      ok: true,
      value: { version: 2 },
    });
    expect(w.order()[0]).toBe('Made-up Bank');
    expect(
      await updateSponsor(w.as(adminId), { ...input, name: 'Late', version: 1 }, w.deps),
    ).toMatchObject({ ok: false, error: { code: 'changed-since-read' } });
    expect(w.activity).toEqual(['content.update_sponsor']);
  });

  it('sets and clears a sponsor’s division, never another season’s (fix 1)', async () => {
    const w = sponsorsWorld();
    const input = { sponsorId: first, tier: 'Gold', name: 'Made-up Co 1', link: null };
    expect(
      await updateSponsor(w.as(adminId), { ...input, divisionId, version: 1 }, w.deps),
    ).toEqual({ ok: true, value: { version: 2 } });
    expect(w.rows[0]).toMatchObject({ divisionId, divisionName: 'North' });
    expect(
      await updateSponsor(
        w.as(adminId),
        { ...input, divisionId: otherDivisionId, version: 2 },
        w.deps,
      ),
    ).toMatchObject({ ok: false, error: { code: 'division-not-found' } });
    expect(w.rows[0]).toMatchObject({ divisionId });
    expect(
      await updateSponsor(w.as(adminId), { ...input, divisionId: null, version: 2 }, w.deps),
    ).toEqual({ ok: true, value: { version: 3 } });
    expect(w.rows[0]).toMatchObject({ divisionId: null, divisionName: null });
  });

  it('removes a sponsor from the list; a removed one is not found again', async () => {
    const w = sponsorsWorld();
    expect(await removeSponsor(w.as(adminId), { sponsorId: second, version: 1 }, w.deps)).toEqual({
      ok: true,
      value: { removed: true },
    });
    expect(w.order()).toEqual(['Made-up Co 1', 'Made-up Co 3']);
    expect(
      await removeSponsor(w.as(adminId), { sponsorId: second, version: 1 }, w.deps),
    ).toMatchObject({ ok: false, error: { code: 'sponsor-not-found' } });
  });
});
