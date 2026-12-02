import { describe, expect, it } from 'vitest';
import { moveSponsor } from './move-sponsor.ts';
import { adminId, grantOf, scorerId, sponsorIds, sponsorsWorld } from './sponsors.test-helper.ts';

const [first = '', second = '', third = ''] = sponsorIds;

describe('content.move_sponsor (step 2.283, T-935)', () => {
  it('moves a sponsor one place up and one place down', async () => {
    const w = sponsorsWorld();
    expect(await moveSponsor(w.as(adminId), { sponsorId: third, direction: 'up' }, w.deps)).toEqual(
      { ok: true, value: { moved: true } },
    );
    expect(w.order()).toEqual(['Made-up Co 1', 'Made-up Co 3', 'Made-up Co 2']);
    await moveSponsor(w.as(adminId), { sponsorId: first, direction: 'down' }, w.deps);
    expect(w.order()).toEqual(['Made-up Co 3', 'Made-up Co 1', 'Made-up Co 2']);
    expect(w.activity).toEqual(['content.move_sponsor', 'content.move_sponsor']);
  });

  it('moves even when an old site gave every sponsor the same place', async () => {
    const w = sponsorsWorld({ sortOrders: [0, 0, 0] });
    await moveSponsor(w.as(adminId), { sponsorId: second, direction: 'up' }, w.deps);
    expect(w.order()).toEqual(['Made-up Co 2', 'Made-up Co 1', 'Made-up Co 3']);
  });

  it('does nothing past either end, and writes no activity line', async () => {
    const w = sponsorsWorld();
    expect(await moveSponsor(w.as(adminId), { sponsorId: first, direction: 'up' }, w.deps)).toEqual(
      { ok: true, value: { moved: false } },
    );
    await moveSponsor(w.as(adminId), { sponsorId: third, direction: 'down' }, w.deps);
    expect(w.order()).toEqual(['Made-up Co 1', 'Made-up Co 2', 'Made-up Co 3']);
    expect(w.activity).toEqual([]);
  });

  it('is refused to a scorekeeper and in an archived league', async () => {
    const scorer = sponsorsWorld({ grants: [grantOf(scorerId, 'scorekeeper')] });
    const asScorer = scorer.as(scorerId);
    expect(
      await moveSponsor(asScorer, { sponsorId: second, direction: 'up' }, scorer.deps),
    ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    const archived = sponsorsWorld({ status: 'archived' });
    expect(
      await moveSponsor(
        archived.as(adminId),
        { sponsorId: second, direction: 'up' },
        archived.deps,
      ),
    ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    expect(archived.order()).toEqual(['Made-up Co 1', 'Made-up Co 2', 'Made-up Co 3']);
  });
});
