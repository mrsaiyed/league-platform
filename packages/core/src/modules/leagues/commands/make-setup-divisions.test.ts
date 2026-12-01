import { describe, expect, it } from 'vitest';
import {
  division,
  programAdminGrant,
  programAdminId,
  seasonId,
  seasons,
} from '../division-test-data.test-helper.ts';
import { memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { makeSetupDivisions } from './make-setup-divisions.ts';

describe('makeSetupDivisions', () => {
  it('makes the empty divisions after those there, and keeps about how many teams', async () => {
    const { db, deps, as } = memoryLeagues({ seasons, divisions: [division(1)] });
    const result = await makeSetupDivisions(
      as(ownerId),
      { seasonId, names: ['District 1', 'District 2'], plannedTeamCount: 12 },
      deps,
    );
    expect(result).toMatchObject({
      ok: true,
      value: { divisionIds: [expect.any(String), expect.any(String)] },
    });
    expect(db.state.divisions.slice(1)).toMatchObject([
      { name: 'District 1', sort: 2, parentDivisionId: null, color: null, seasonId },
      { name: 'District 2', sort: 3, parentDivisionId: null, color: null, seasonId },
    ]);
    expect(db.state.setup?.plannedTeamCount).toBe(12);
    expect(db.state.activity).toMatchObject([
      { action: 'leagues.make_setup_divisions', details: { divisions: 2 } },
    ]);
  });

  it('none asked makes none, and a team count left out is kept as it was', async () => {
    const { db, deps, as } = memoryLeagues({ seasons });
    db.state.setup = { setUpAt: null, type: null, plannedTeamCount: 6 };
    expect(await makeSetupDivisions(as(ownerId), { seasonId, names: [] }, deps)).toMatchObject({
      ok: true,
      value: { divisionIds: [] },
    });
    expect(db.state.divisions).toEqual([]);
    expect(db.state.setup?.plannedTeamCount).toBe(6);
  });

  it('refuses two names the same whatever the capitals, making none', async () => {
    const { db, deps, as } = memoryLeagues({ seasons });
    const result = await makeSetupDivisions(
      as(ownerId),
      { seasonId, names: ['North', 'north'] },
      deps,
    );
    expect(result).toEqual({ ok: false, error: { code: 'division-name-taken' } });
    expect(db.state.divisions).toEqual([]);
  });

  it('refuses a season that is not there, a team count out of range, more than 20', async () => {
    const { deps, as } = memoryLeagues({ seasons });
    expect(
      await makeSetupDivisions(
        as(ownerId),
        { seasonId: '01900000-0000-7000-8000-0000000000cf', names: ['A'] },
        deps,
      ),
    ).toEqual({ ok: false, error: { code: 'season-not-found' } });
    expect(
      await makeSetupDivisions(as(ownerId), { seasonId, names: [], plannedTeamCount: 1 }, deps),
    ).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    const many = Array.from({ length: 21 }, (_, i) => `D${i}`);
    expect(await makeSetupDivisions(as(ownerId), { seasonId, names: many }, deps)).toMatchObject({
      ok: false,
      error: { code: 'invalid-input' },
    });
  });

  it('is refused in an archived season (O-12)', async () => {
    const { db, deps, as } = memoryLeagues({
      seasons: seasons.map((s) => ({ ...s, status: 'completed' as const })),
    });
    expect(await makeSetupDivisions(as(ownerId), { seasonId, names: ['A'] }, deps)).toEqual({
      ok: false,
      error: { code: 'season-archived' },
    });
    expect(db.state.divisions).toEqual([]);
  });

  it("is refused to an admin limited to the season's own program (the set-up is league-wide)", async () => {
    const { db, deps, as } = memoryLeagues({ seasons, grants: [programAdminGrant] });
    expect(
      await makeSetupDivisions(as(programAdminId), { seasonId, names: ['A'] }, deps),
    ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    expect(db.state.divisions).toEqual([]);
  });

  it('sent no season, reuses the season a broken try made by that name, in one save (fix 2)', async () => {
    const newSeason = { name: 'Fall 2026', slug: 'fall-2026' };
    const { db, deps, as } = memoryLeagues({
      seasons: [
        { id: seasonId, programId: 'program-default', slug: 'fall-2026', isCurrent: false },
      ],
    });
    const result = await makeSetupDivisions(
      as(ownerId),
      { seasonId: null, newSeason, names: ['District 1'], plannedTeamCount: 8 },
      deps,
    );
    expect(result).toMatchObject({ ok: true });
    expect(db.state.seasons).toHaveLength(1);
    expect(db.state.seasons[0]).toMatchObject({ id: seasonId, isCurrent: true });
    expect(db.state.divisions).toMatchObject([{ name: 'District 1', seasonId }]);
    expect(db.state.activity.map((a) => a.action)).toEqual([
      'leagues.set_current_season',
      'leagues.make_setup_divisions',
    ]);
  });

  it('sent no season and the league has none, makes it current with the divisions', async () => {
    const { db, deps, as } = memoryLeagues();
    const result = await makeSetupDivisions(
      as(ownerId),
      { seasonId: null, newSeason: { name: 'Fall 2026', slug: 'fall-2026' }, names: [] },
      deps,
    );
    expect(result).toMatchObject({ ok: true });
    expect(db.state.seasons).toMatchObject([{ slug: 'fall-2026', isCurrent: true }]);
  });
});
