import { describe, expect, it } from 'vitest';
import { addSponsor } from './add-sponsor.ts';
import {
  adminId,
  divisionId,
  otherDivisionId,
  otherSeasonId,
  seasonId,
  sponsorsWorld,
} from './sponsors.test-helper.ts';

describe('content.add_sponsor (step 2.283, T-935)', () => {
  it('adds a sponsor last, an empty link as none', async () => {
    const w = sponsorsWorld();
    const r = await addSponsor(
      w.as(adminId),
      { seasonId, divisionId: null, tier: ' Silver ', name: 'Made-up Bakery', link: '' },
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
      { seasonId, divisionId: null, tier: 'Gold', name: 'X', link: 'javascript:alert(1)' },
      w.deps,
    );
    expect(bad).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    const elsewhere = await addSponsor(
      w.as(adminId),
      { seasonId: otherSeasonId, divisionId: null, tier: 'Gold', name: 'X', link: null },
      w.deps,
    );
    expect(elsewhere).toMatchObject({ ok: false, error: { code: 'season-not-found' } });
    expect(w.activity).toEqual([]);
  });

  it('adds a sponsor of one of the season’s divisions, never another season’s (fix 1)', async () => {
    const w = sponsorsWorld();
    const r = await addSponsor(
      w.as(adminId),
      { seasonId, divisionId, tier: 'Gold', name: 'Made-up Deli', link: null },
      w.deps,
    );
    expect(r.ok).toBe(true);
    expect(w.rows.at(-1)).toMatchObject({ name: 'Made-up Deli', divisionId });
    const elsewhere = await addSponsor(
      w.as(adminId),
      { seasonId, divisionId: otherDivisionId, tier: 'Gold', name: 'X', link: null },
      w.deps,
    );
    expect(elsewhere).toMatchObject({ ok: false, error: { code: 'division-not-found' } });
    expect(w.rows.some((row) => row.name === 'X')).toBe(false);
  });

  it('refuses a link with a control character or a space of either kind (fix 1)', async () => {
    const w = sponsorsWorld();
    for (const odd of ['\u0085', '\u00a0', '\ufeff', '\u0007', ' ']) {
      const r = await addSponsor(
        w.as(adminId),
        { seasonId, divisionId: null, tier: 'Gold', name: 'X', link: `https://a${odd}b.example` },
        w.deps,
      );
      expect(r, JSON.stringify(odd)).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    }
    const fine = await addSponsor(
      w.as(adminId),
      {
        seasonId,
        divisionId: null,
        tier: 'Gold',
        name: 'X',
        link: 'HTTPS://Made-up.example/a?b=1',
      },
      w.deps,
    );
    expect(fine.ok).toBe(true);
  });
});
