import { describe, expect, it } from 'vitest';
import { addSponsor } from './add-sponsor.ts';
import { adminId, otherSeasonId, seasonId, sponsorsWorld } from './sponsors.test-helper.ts';

describe('content.add_sponsor (step 2.283, T-935)', () => {
  it('adds a sponsor last, an empty link as none', async () => {
    const w = sponsorsWorld();
    const r = await addSponsor(
      w.as(adminId),
      { seasonId, tier: ' Silver ', name: 'Made-up Bakery', link: '' },
      w.deps,
    );
    expect(r.ok).toBe(true);
    expect(w.order().at(-1)).toBe('Made-up Bakery');
    expect(w.rows.at(-1)).toMatchObject({ tier: 'Silver', link: null });
    expect(w.activity).toEqual(['content.add_sponsor']);
  });

  it('refuses a link that is not a web address, and a season not the league’s', async () => {
    const w = sponsorsWorld();
    const bad = await addSponsor(
      w.as(adminId),
      { seasonId, tier: 'Gold', name: 'X', link: 'javascript:alert(1)' },
      w.deps,
    );
    expect(bad).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    const elsewhere = await addSponsor(
      w.as(adminId),
      { seasonId: otherSeasonId, tier: 'Gold', name: 'X', link: null },
      w.deps,
    );
    expect(elsewhere).toMatchObject({ ok: false, error: { code: 'season-not-found' } });
    expect(w.activity).toEqual([]);
  });
});
