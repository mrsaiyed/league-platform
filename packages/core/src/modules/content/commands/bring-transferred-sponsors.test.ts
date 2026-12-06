// Bringing a season's sponsors from the old site (step 2.283), with its test beside it
// (step 2.334, T-1032): a second run changes nothing, a division of another season is
// refused before anything is written, and more than a season keeps is refused.
import { describe, expect, it } from 'vitest';
import { bringTransferredSponsors } from './bring-transferred-sponsors.ts';
import { sponsorsPerSeasonMax } from './sponsor-fields.ts';
import {
  adminId,
  grantOf,
  scorerId,
  seasonId,
  transferWorld,
} from './transfer-world.test-helper.ts';

const id = (n: number) => `01900000-0000-7000-8000-0000000f${String(n).padStart(4, '0')}`;
const sponsor = (n: number) => ({
  id: id(n),
  sourceKey: `s:${n}`,
  divisionId: null,
  tier: 'Gold',
  name: `Made-up Co ${n}`,
  sortOrder: n,
});

function world(options: Parameters<typeof transferWorld>[1] = {}, held = true) {
  const seen = new Set<string>();
  const w = transferWorld(
    {
      seasonThere: async (s) => s === seasonId,
      seasonHoldsDivisions: async () => held,
      insertTransferredSponsor: async (s) => !seen.has(s.id) && !!seen.add(s.id),
    },
    options,
  );
  return { ...w, seen };
}

describe('content.bring_transferred_sponsors', () => {
  it('brings the sponsors once, and a second run, or one an admin removed, changes nothing', async () => {
    const { deps, as, activity } = world();
    const input = { seasonId, sponsors: [sponsor(1), sponsor(2)] };
    expect(await bringTransferredSponsors(as(adminId), input, deps)).toEqual({
      ok: true,
      value: { sponsorsMade: 2, sponsorsFound: 0 },
    });
    expect(await bringTransferredSponsors(as(adminId), input, deps)).toEqual({
      ok: true,
      value: { sponsorsMade: 0, sponsorsFound: 2 },
    });
    expect(activity).toEqual([
      { action: 'content.bring_transferred_sponsors', details: { sponsorsMade: 2 } },
    ]);
  });

  it("refuses a missing season and a division that is not the season's, writing nothing", async () => {
    const { deps, as, seen } = world();
    expect(
      await bringTransferredSponsors(
        as(adminId),
        { seasonId: id(9), sponsors: [sponsor(1)] },
        deps,
      ),
    ).toEqual({ ok: false, error: { code: 'season-not-found' } });
    const strange = world({}, false);
    expect(
      await bringTransferredSponsors(
        strange.as(adminId),
        { seasonId, sponsors: [{ ...sponsor(1), divisionId: id(8) }] },
        strange.deps,
      ),
    ).toEqual({ ok: false, error: { code: 'not-in-season' } });
    expect([...seen, ...strange.seen]).toEqual([]);
  });

  it('refuses too many sponsors, an empty name, and a scorekeeper', async () => {
    const { deps, as, seen } = world({
      grants: [grantOf(adminId, 'admin'), grantOf(scorerId, 'scorekeeper')],
    });
    const many = Array.from({ length: sponsorsPerSeasonMax + 1 }, (_, n) => sponsor(n + 1));
    expect(
      await bringTransferredSponsors(as(adminId), { seasonId, sponsors: many }, deps),
    ).toMatchObject({
      ok: false,
      error: { code: 'invalid-input' },
    });
    expect(
      await bringTransferredSponsors(
        as(adminId),
        { seasonId, sponsors: [{ ...sponsor(1), name: ' ' }] },
        deps,
      ),
    ).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    expect(
      await bringTransferredSponsors(as(scorerId), { seasonId, sponsors: [sponsor(1)] }, deps),
    ).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(seen.size).toBe(0);
  });
});
