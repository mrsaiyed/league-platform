// Renaming an award (step 2.282), with its test beside it (step 2.334, T-1032).
import { describe, expect, it } from 'vitest';
import type { AwardTypeRecord } from '../ports.ts';
import { renameAwardType } from './rename-award-type.ts';
import { adminId, scorerId, grantOf, transferWorld } from './transfer-world.test-helper.ts';

const typeId = '01900000-0000-7000-8000-0000000000c2';
const kept: AwardTypeRecord = {
  id: typeId,
  name: 'Made-up Award',
  sourceKey: null,
  sortOrder: 0,
  cadence: 'round',
  version: 3,
};

function world(options: Parameters<typeof transferWorld>[1] = {}) {
  const calls: unknown[][] = [];
  const w = transferWorld(
    {
      findAwardType: async (id) => (id === typeId ? kept : undefined),
      renameAwardType: async (...args) => {
        calls.push(args);
        return args[2] === kept.version ? kept.version + 1 : undefined;
      },
    },
    options,
  );
  return { ...w, calls };
}

describe('content.rename_award_type', () => {
  it('renames at the version read, trims the name, and logs it', async () => {
    const { deps, as, calls, activity } = world();
    expect(
      await renameAwardType(
        as(adminId),
        { awardTypeId: typeId, name: '  New name ', version: 3 },
        deps,
      ),
    ).toEqual({ ok: true, value: { version: 4 } });
    expect(calls).toEqual([[typeId, 'New name', 3]]);
    expect(activity).toEqual([
      { action: 'content.rename_award_type', details: { name: 'New name' } },
    ]);
  });

  it('answers with no write and no log when the name is the same', async () => {
    const { deps, as, calls, activity } = world();
    expect(
      await renameAwardType(
        as(adminId),
        { awardTypeId: typeId, name: 'Made-up Award', version: 3 },
        deps,
      ),
    ).toEqual({ ok: true, value: { version: 3 } });
    expect(calls).toEqual([]);
    expect(activity).toEqual([]);
  });

  it('refuses an award that is not there and a version that changed', async () => {
    const { deps, as, activity } = world();
    const other = '01900000-0000-7000-8000-0000000000c9';
    expect(
      await renameAwardType(as(adminId), { awardTypeId: other, name: 'X', version: 3 }, deps),
    ).toEqual({
      ok: false,
      error: { code: 'award-type-not-found' },
    });
    expect(
      await renameAwardType(as(adminId), { awardTypeId: typeId, name: 'X', version: 2 }, deps),
    ).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(activity).toEqual([]);
  });

  it('refuses an empty or over-long name, a scorekeeper, and an archived league', async () => {
    const { deps, as, calls } = world({
      grants: [grantOf(adminId, 'admin'), grantOf(scorerId, 'scorekeeper')],
    });
    for (const name of ['   ', 'x'.repeat(81)]) {
      expect(
        await renameAwardType(as(adminId), { awardTypeId: typeId, name, version: 3 }, deps),
      ).toMatchObject({
        ok: false,
        error: { code: 'invalid-input' },
      });
    }
    expect(
      await renameAwardType(as(scorerId), { awardTypeId: typeId, name: 'X', version: 3 }, deps),
    ).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    const archived = world({ status: 'archived' });
    expect(
      await renameAwardType(
        archived.as(adminId),
        { awardTypeId: typeId, name: 'X', version: 3 },
        archived.deps,
      ),
    ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    expect([...calls, ...archived.calls]).toEqual([]);
  });
});
