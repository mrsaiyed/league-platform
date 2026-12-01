import { describe, expect, it } from 'vitest';
import { programAdminGrant, programAdminId } from '../division-test-data.test-helper.ts';
import { leagueId, memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { finishLeagueSetup } from './finish-league-setup.ts';

describe('finishLeagueSetup', () => {
  it('marks the league set up once, and says so on a second save', async () => {
    const { db, deps, as } = memoryLeagues();
    expect(await finishLeagueSetup(as(ownerId), { skipped: true }, deps)).toEqual({
      ok: true,
      value: { alreadySetUp: false },
    });
    const first = db.state.setup?.setUpAt;
    expect(first).toEqual(expect.any(String));
    expect(await finishLeagueSetup(as(ownerId), { skipped: false }, deps)).toEqual({
      ok: true,
      value: { alreadySetUp: true },
    });
    expect(db.state.setup?.setUpAt).toBe(first);
    expect(db.state.activity).toMatchObject([
      { action: 'leagues.finish_setup', targetId: leagueId, details: { skipped: 'true' } },
    ]);
  });

  it('is refused in an archived league and to an admin limited to one program', async () => {
    const archived = memoryLeagues();
    if (archived.db.state.league !== undefined) {
      archived.db.state.league = { ...archived.db.state.league, status: 'archived' };
    }
    expect(
      await finishLeagueSetup(archived.as(ownerId), { skipped: true }, archived.deps),
    ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    const limited = memoryLeagues({ grants: [programAdminGrant] });
    expect(
      await finishLeagueSetup(limited.as(programAdminId), { skipped: true }, limited.deps),
    ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    expect(archived.db.state.setup).toBeUndefined();
    expect(limited.db.state.setup).toBeUndefined();
  });
});
