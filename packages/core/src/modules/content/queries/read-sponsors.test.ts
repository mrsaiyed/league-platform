import { describe, expect, it } from 'vitest';
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../../command/testing/memory-transaction.ts';
import type { Grant } from '../../access/index.ts';
import type { ContentStore, ContentTx, SponsorRecord } from '../ports.ts';
import { readSponsors } from './read-sponsors.ts';

// Step 2.83's review: the sponsors read had no test beside it (CLAUDE.md, one command per
// file with its test), only its rows in the role matrix and the isolation harness.

const leagueId = '01900000-0000-7000-8000-000000000001';
const seasonId = '01900000-0000-7000-8000-0000000000c1';
const otherSeasonId = '01900000-0000-7000-8000-0000000000c2';
const ownerId = '01900000-0000-7000-8000-0000000000a1';
const adminId = '01900000-0000-7000-8000-0000000000a2';
const scorerId = '01900000-0000-7000-8000-0000000000a3';
const grantOf = (accountId: string, role: Grant['role']): Grant => ({
  id: `grant-${accountId}`,
  accountId,
  role,
  scope: { type: 'league' },
  grantedByAccountId: ownerId,
  revokedAt: null,
});

const sponsor: SponsorRecord = {
  id: 'sponsor-1',
  seasonId,
  tier: 'Title sponsor',
  name: 'Made-up Bakery',
  link: null,
  divisionId: null,
  divisionName: null,
  sortOrder: 0,
  version: 1,
  logoId: null,
};

const content = {
  seasonThere: async (id: string) => id === seasonId,
  listSponsors: async (id: string) => (id === seasonId ? [sponsor] : []),
} as Pick<ContentStore, 'seasonThere' | 'listSponsors'> as ContentStore;

function world(grants: Grant[], status = 'live') {
  const db = memoryDatabase({ grants });
  const transaction = memoryTransaction(
    db,
    (s, jobs): ContentTx => ({
      jobs,
      access: {
        ownerAccountId: async () => ownerId,
        leagueStatus: async () => status,
        activeGrantsOf: async (account) => s.grants.filter((g) => g.accountId === account),
      },
      activity: { record: async () => undefined, list: async () => [] },
      content,
    }),
  );
  const deps = testDeps(transaction);
  const as = (accountId: string | null) => ({ leagueId, accountId, requestId: 'r-1' });
  return { deps, as };
}

describe('content.read_sponsors (step 2.283)', () => {
  it("gives one who may edit content the season's sponsors and that they may change them", async () => {
    const { deps, as } = world([grantOf(adminId, 'admin')]);
    expect(await readSponsors(as(adminId), { seasonId }, deps)).toEqual({
      ok: true,
      value: { sponsors: [sponsor], mayEdit: true },
    });
  });

  it('still reads in an archived league, but says they may not be changed (U-9)', async () => {
    const { deps, as } = world([grantOf(adminId, 'admin')], 'archived');
    expect(await readSponsors(as(adminId), { seasonId }, deps)).toEqual({
      ok: true,
      value: { sponsors: [sponsor], mayEdit: false },
    });
  });

  it('answers season-not-found for a season the league does not hold', async () => {
    const { deps, as } = world([grantOf(adminId, 'admin')]);
    expect(await readSponsors(as(adminId), { seasonId: otherSeasonId }, deps)).toEqual({
      ok: false,
      error: { code: 'season-not-found' },
    });
  });

  it('refuses a scorekeeper and one with no grant, and shows them no sponsor', async () => {
    for (const [grants, who] of [
      [[grantOf(scorerId, 'scorekeeper')], scorerId],
      [[], scorerId],
      [[grantOf(adminId, 'admin')], null],
    ] as const) {
      const { deps, as } = world([...grants]);
      const result = await readSponsors(as(who), { seasonId }, deps);
      expect(result).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
      expect(JSON.stringify(result)).not.toContain('Made-up Bakery');
    }
  });
});
