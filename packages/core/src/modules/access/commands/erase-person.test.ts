import { describe, expect, it } from 'vitest';
import {
  adminId,
  grantOf,
  memoryAccess,
  ownerId,
  strangerId,
} from '../memory-access.test-helper.ts';
import { erasePerson } from './erase-person.ts';

const personId = '01900000-0000-7000-8000-0000000000d1';
const registrarId = '01900000-0000-7000-8000-0000000000a4';

describe('erasePerson (T-527)', () => {
  it('erases the person for the owner or an admin and logs the reason, no name', async () => {
    for (const who of [ownerId, adminId]) {
      const { db, deps, as } = memoryAccess({ people: { [personId]: { erased: false } } });
      expect(await erasePerson(as(who), { personId, reason: 'guardianAsked' }, deps)).toEqual({
        ok: true,
        value: { personId },
      });
      expect(db.state.people[personId]?.erased).toBe(true);
      expect(db.state.activity.at(-1)).toMatchObject({
        action: 'people.erase_person',
        targetType: 'person',
        targetId: personId,
        details: { reason: 'guardianAsked' },
      });
      // Its league's pages kept at the edge are all cleared after commit (T-696).
      expect(db.jobs).toEqual([
        expect.objectContaining({ type: 'cache.clear', leagueId: as(who).leagueId, ids: {} }),
      ]);
    }
  });

  it('is refused to a registrar and to anyone else, changing nothing', async () => {
    for (const who of [registrarId, strangerId]) {
      const { db, deps, as } = memoryAccess({
        people: { [personId]: { erased: false } },
        grants: [grantOf(adminId, 'admin'), grantOf(registrarId, 'registrar')],
      });
      expect(await erasePerson(as(who), { personId, reason: 'personAsked' }, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
      expect(db.state.people[personId]?.erased).toBe(false);
      expect(db.state.activity).toEqual([]);
    }
  });

  it('answers already-erased to a second erasure and logs nothing more (T-550)', async () => {
    const { db, deps, as } = memoryAccess({ people: { [personId]: { erased: false } } });
    expect(await erasePerson(as(ownerId), { personId, reason: 'personAsked' }, deps)).toMatchObject(
      {
        ok: true,
      },
    );
    expect(await erasePerson(as(ownerId), { personId, reason: 'personAsked' }, deps)).toMatchObject(
      {
        error: { code: 'already-erased' },
      },
    );
    expect(db.state.activity.filter((row) => row.action === 'people.erase_person')).toHaveLength(1);
  });

  it('works in an archived or suspended league (S-139)', async () => {
    for (const status of ['archived', 'suspended']) {
      const { db, deps, as } = memoryAccess({ status, people: { [personId]: { erased: false } } });
      expect(
        await erasePerson(as(adminId), { personId, reason: 'personAsked' }, deps),
      ).toMatchObject({ ok: true });
      expect(db.state.people[personId]?.erased).toBe(true);
    }
  });

  it('says so when the league has no such person, and takes only a reason from the list', async () => {
    const { deps, as } = memoryAccess();
    expect(await erasePerson(as(ownerId), { personId, reason: 'personAsked' }, deps)).toMatchObject(
      {
        error: { code: 'person-not-found' },
      },
    );
    expect(
      await erasePerson(as(ownerId), { personId, reason: 'because I said so' } as never, deps),
    ).toMatchObject({ ok: false });
  });
});
