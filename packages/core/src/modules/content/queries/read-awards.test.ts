import { describe, expect, it } from 'vitest';
import { testDeps } from '../../../command/testing/memory-transaction.ts';
import {
  adminId,
  grantOf,
  memoryAccess,
  strangerId,
} from '../../access/memory-access.test-helper.ts';
import type { AwardTypeRecord, ContentStore, ContentTx, KeptAwardNote } from '../ports.ts';
import { readAwards } from './read-awards.ts';

const types: AwardTypeRecord[] = [
  { id: 'type-1', name: 'Akhlaq', sourceKey: 'akhlaq', sortOrder: 0, version: 1 },
];
const notes: KeptAwardNote[] = [
  {
    awardId: 'award-1',
    seasonName: 'Season 1',
    roundNumber: 2,
    typeName: 'Akhlaq',
    note: 'Yusuf A',
  },
];

function world(grants = [grantOf(adminId, 'admin')]) {
  const base = memoryAccess({ grants });
  const content: ContentStore = {
    listAwardTypes: async () => types,
    listKeptNotes: async () => notes,
    findAwardType: async () => undefined,
    insertAwardType: async () => false,
    renameAwardType: async () => undefined,
    insertAward: async () => false,
    seasonThere: async () => false,
  };
  const deps = testDeps<ContentTx>((context, work) =>
    base.deps.transaction(context, (tx) => work({ ...tx, content })),
  );
  return { deps, as: base.as };
}

describe('content.read_awards (step 2.282, T-921)', () => {
  it('gives one who may edit the league the awards and the kept names', async () => {
    const { deps, as } = world();
    expect(await readAwards(as(adminId), {}, deps)).toEqual({
      ok: true,
      value: { types, notes },
    });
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
