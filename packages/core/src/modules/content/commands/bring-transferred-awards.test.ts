// Bringing a season's awards from the old site (step 2.282), with its test beside it
// (step 2.334, T-1032): a second run changes nothing, and a round, team or person of
// another season is refused before anything is written.
import { describe, expect, it } from 'vitest';
import { bringTransferredAwards } from './bring-transferred-awards.ts';
import {
  adminId,
  grantOf,
  scorerId,
  seasonId,
  transferWorld,
} from './transfer-world.test-helper.ts';

const id = (n: number) => `01900000-0000-7000-8000-0000000e${String(n).padStart(4, '0')}`;
const type = {
  id: id(1),
  name: 'Made-up MVP',
  sourceKey: 'mvp',
  sortOrder: 0,
  cadence: 'season' as const,
};
const award = {
  id: id(2),
  sourceKey: 'mvp:1',
  awardTypeId: id(1),
  roundId: null,
  personId: id(3),
  teamId: null,
  note: null,
  sortOrder: 0,
};
const input = { seasonId, types: [type], awards: [award] };

function world(options: Parameters<typeof transferWorld>[1] = {}, held = true) {
  const seen = { types: new Set<string>(), awards: new Set<string>() };
  const w = transferWorld(
    {
      seasonThere: async (s) => s === seasonId,
      seasonHoldsAll: async () => held,
      insertAwardType: async (t) => !seen.types.has(t.id) && !!seen.types.add(t.id),
      insertAward: async (a) => !seen.awards.has(a.id) && !!seen.awards.add(a.id),
    },
    options,
  );
  return { ...w, seen };
}

describe('content.bring_transferred_awards', () => {
  it('brings the types and awards once, and a second run finds them all', async () => {
    const { deps, as, activity } = world();
    expect(await bringTransferredAwards(as(adminId), input, deps)).toEqual({
      ok: true,
      value: { typesMade: 1, awardsMade: 1, awardsFound: 0 },
    });
    expect(await bringTransferredAwards(as(adminId), input, deps)).toEqual({
      ok: true,
      value: { typesMade: 0, awardsMade: 0, awardsFound: 1 },
    });
    // Only the run that changed something is logged.
    expect(activity).toEqual([
      {
        action: 'content.bring_transferred_awards',
        details: { typesMade: 1, awardsMade: 1 },
      },
    ]);
  });

  it("refuses a season that is not there, and rows that are not the season's own, writing nothing", async () => {
    const { deps, as, seen } = world();
    expect(await bringTransferredAwards(as(adminId), { ...input, seasonId: id(9) }, deps)).toEqual({
      ok: false,
      error: { code: 'season-not-found' },
    });
    const strangers = world({}, false);
    expect(await bringTransferredAwards(strangers.as(adminId), input, strangers.deps)).toEqual({
      ok: false,
      error: { code: 'not-in-season' },
    });
    expect([
      ...seen.types,
      ...seen.awards,
      ...strangers.seen.types,
      ...strangers.seen.awards,
    ]).toEqual([]);
  });

  it('refuses an award with two winners, and a scorekeeper', async () => {
    const { deps, as, seen } = world({
      grants: [grantOf(adminId, 'admin'), grantOf(scorerId, 'scorekeeper')],
    });
    const two = { ...input, awards: [{ ...award, teamId: id(4) }] };
    expect(await bringTransferredAwards(as(adminId), two, deps)).toMatchObject({
      ok: false,
      error: { code: 'invalid-input' },
    });
    expect(await bringTransferredAwards(as(scorerId), input, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(seen.awards.size).toBe(0);
  });
});
