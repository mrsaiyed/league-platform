// deleteLeague on a stand-in store (step 2.133 part 1, O-10); the database's own part
// (hidden from every read, restored, purged after 30 days) is tested in packages/database
// (stores/delete-league-commands.test.ts).
import { describe, expect, it } from 'vitest';
import { grantOf } from '../memory-bin.test-helper.ts';
import { memoryLeagues, ownerId, staffId } from '../memory-leagues.test-helper.ts';
import { deleteLeague } from './delete-league.ts';

const adminId = '01900000-0000-7000-8000-0000000000d1';
const registrarId = '01900000-0000-7000-8000-0000000000d2';
const scorekeeperId = '01900000-0000-7000-8000-0000000000d3';

function league() {
  return memoryLeagues({
    grants: [
      grantOf(adminId, 'admin'),
      grantOf(registrarId, 'registrar'),
      grantOf(scorekeeperId, 'scorekeeper'),
    ],
  });
}

describe('deleteLeague', () => {
  it('lets the owner only delete it, and logs it', async () => {
    const { db, deps, as } = league();
    const version = db.state.league?.version ?? 0;
    for (const who of [adminId, registrarId, scorekeeperId, staffId, null]) {
      expect(await deleteLeague(as(who), { version }, deps)).toMatchObject({
        ok: false,
        error: { code: 'not-allowed' },
      });
    }
    expect(db.state.league).toBeDefined();
    expect(await deleteLeague(as(ownerId), { version }, deps)).toMatchObject({ ok: true });
    expect(db.state.league).toBeUndefined();
    expect(db.state.activity.map((entry) => entry.action)).toEqual(['leagues.delete']);
  });

  it('refuses a version the person did not see, changing nothing', async () => {
    const { db, deps, as } = league();
    const version = (db.state.league?.version ?? 0) + 1;
    expect(await deleteLeague(as(ownerId), { version }, deps)).toMatchObject({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(db.state.league).toBeDefined();
    expect(db.state.activity).toEqual([]);
  });
});
