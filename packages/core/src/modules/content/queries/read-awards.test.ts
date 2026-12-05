import { describe, expect, it } from 'vitest';
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../../command/testing/memory-transaction.ts';
import type { Grant } from '../../access/index.ts';
import type { AwardTypeRecord, ContentStore, ContentTx, KeptAwardNote } from '../ports.ts';
import { readAwards } from './read-awards.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const ownerId = '01900000-0000-7000-8000-0000000000a1';
const adminId = '01900000-0000-7000-8000-0000000000a2';
const strangerId = '01900000-0000-7000-8000-0000000000a3';
const editorId = '01900000-0000-7000-8000-0000000000a4';
const grantOf = (accountId: string, role: Grant['role']): Grant => ({
  id: `grant-${accountId}`,
  accountId,
  role,
  scope: { type: 'league' },
  grantedByAccountId: ownerId,
  revokedAt: null,
});

const types: AwardTypeRecord[] = [
  { id: 'type-1', name: 'Akhlaq', sourceKey: 'akhlaq', sortOrder: 0, cadence: 'round', version: 1 },
];
const notes: KeptAwardNote[] = [
  {
    awardId: 'award-1',
    seasonName: 'Season 1',
    roundNumber: 2,
    typeName: 'Akhlaq',
    note: 'Yusuf A',
    seasonInBin: false,
  },
];
const content: ContentStore = {
  listAwardTypes: async () => types,
  listKeptNotes: async () => notes,
  findAwardType: async () => undefined,
  insertAwardType: async () => false,
  renameAwardType: async () => undefined,
  insertAward: async () => false,
  addAwardType: async () => '',
  awardTypeInUse: async () => false,
  removeAwardType: async () => false,
  listGivenAwards: async () => [],
  awardChoices: async () => ({ rounds: [], teams: [], people: [] }),
  seasonAwardRows: async () => [],
  leagueAudience: async () => undefined,
  leagueSettingRows: async () => [],
  findAward: async () => undefined,
  giveAward: async () => '',
  changeAward: async () => undefined,
  removeAward: async () => false,
  seasonThere: async () => false,
  seasonHoldsAll: async () => false,
  clearAwardNote: async () => false,
  listSponsors: async () => [],
  findSponsor: async () => undefined,
  insertTransferredSponsor: async () => false,
  addSponsor: async () => '',
  updateSponsor: async () => undefined,
  removeSponsor: async () => false,
  setSponsorOrder: async () => undefined,
  seasonHoldsDivisions: async () => false,
};

function world(grants: Grant[] = [grantOf(adminId, 'admin')]) {
  const db = memoryDatabase({ grants });
  const transaction = memoryTransaction(
    db,
    (s, jobs): ContentTx => ({
      jobs,
      access: {
        ownerAccountId: async () => ownerId,
        leagueStatus: async () => 'live',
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

describe('content.read_awards (step 2.282, T-921)', () => {
  it('gives one who may edit the league the awards and the kept names', async () => {
    const { deps, as } = world();
    expect(await readAwards(as(adminId), {}, deps)).toEqual({
      ok: true,
      value: { types, notes, mayEdit: true, seesPeople: true },
    });
  });

  it('tells an editor, who may not read people, that a name is kept, never the name (step 2.329, S-363)', async () => {
    const { deps, as } = world([grantOf(adminId, 'admin'), grantOf(editorId, 'editor')]);
    const result = await readAwards(as(editorId), {}, deps);
    expect(result).toEqual({
      ok: true,
      value: {
        types,
        notes: [
          {
            awardId: 'award-1',
            seasonName: 'Season 1',
            roundNumber: 2,
            typeName: 'Akhlaq',
            withheld: true,
            seasonInBin: false,
          },
        ],
        // The editor may still remove the kept name: the admin's choice stays open.
        mayEdit: true,
        seesPeople: false,
      },
    });
    expect(JSON.stringify(result)).not.toContain('Yusuf');
  });

  it('shows a kept name to nobody else: one with no grant, or a scorekeeper', async () => {
    for (const grants of [[], [grantOf(strangerId, 'scorekeeper')]]) {
      const { deps, as } = world(grants);
      const result = await readAwards(as(strangerId), {}, deps);
      expect(result).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
      expect(JSON.stringify(result)).not.toContain('Yusuf A');
    }
  });
});
