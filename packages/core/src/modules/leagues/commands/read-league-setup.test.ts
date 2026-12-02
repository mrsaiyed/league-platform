import { describe, expect, it } from 'vitest';
import { programAdminGrant, programAdminId } from '../division-test-data.test-helper.ts';
import { memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { readLeagueSetup } from './read-league-setup.ts';

const defaultSeason = '01900000-0000-7000-8000-0000000000c9';

describe('readLeagueSetup', () => {
  it('offers the set-up to a league not set up, with its current season', async () => {
    const { deps, as } = memoryLeagues({
      seasons: [{ id: defaultSeason, programId: 'program-default', slug: 'one', isCurrent: true }],
    });
    expect(await readLeagueSetup(as(ownerId), {}, deps)).toEqual({
      ok: true,
      value: {
        offered: true,
        setUpAt: null,
        type: null,
        plannedTeamCount: null,
        currentSeasonId: defaultSeason,
        sport: { key: 'basketball', name: null },
      },
    });
  });

  it('never offers it to a league already set up, and gives no season when there is none', async () => {
    const { db, deps, as } = memoryLeagues();
    db.state.setup = { setUpAt: '2026-11-30T10:00:00.000Z', type: 'school', plannedTeamCount: 8 };
    expect(await readLeagueSetup(as(ownerId), {}, deps)).toMatchObject({
      ok: true,
      value: { offered: false, type: 'school', plannedTeamCount: 8, currentSeasonId: null },
    });
  });

  it('does not offer it in an archived or suspended league, which still reads it', async () => {
    for (const status of ['archived', 'suspended'] as const) {
      const { db, deps, as } = memoryLeagues();
      if (db.state.league !== undefined) db.state.league = { ...db.state.league, status };
      expect(await readLeagueSetup(as(ownerId), {}, deps)).toMatchObject({
        ok: true,
        value: { offered: false },
      });
    }
  });

  it('is refused to an admin limited to one program', async () => {
    const { deps, as } = memoryLeagues({ grants: [programAdminGrant] });
    expect(await readLeagueSetup(as(programAdminId), {}, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
  });
});
