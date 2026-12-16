// Step 2.361: the made-up association's places, read back from the seeded database and put
// through the product's own travel estimator (packages/providers, T-1091), as the Districts
// screen will (design divisions-by-place §9). The database never imports providers, so this
// check lives with the apps, which wire both.
import { seededDemoPlaces } from '@srleagues/database';
import { straightLineMiles } from '@srleagues/providers';
import { describe, expect, it } from 'vitest';

describe('the demo league placed (step 2.361)', () => {
  it("computes District 4's 75-mile trip, and the other districts' longest, from the seeded points", async () => {
    const rows = await seededDemoPlaces();
    expect(rows).toHaveLength(24);
    const longest = new Map<string, number>();
    for (const a of rows) {
      for (const b of rows) {
        if (a.district !== b.district) continue;
        const miles = straightLineMiles({ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon });
        longest.set(a.district, Math.max(longest.get(a.district) ?? 0, miles));
      }
    }
    // Said as the screens say it (design section 3: from 10 miles up, to the nearest 5).
    const about = (miles: number) => Math.round(miles / 5) * 5;
    const said = ['District 1', 'District 2', 'District 3', 'District 4'].map((d) =>
      about(longest.get(d)!),
    );
    // The design's "about 50, 35, 45 and 75 miles" (section 9).
    expect(said).toEqual([50, 35, 45, 75]);
    expect(Math.max(...longest.values())).toBe(longest.get('District 4'));
  }, 240_000);
});
