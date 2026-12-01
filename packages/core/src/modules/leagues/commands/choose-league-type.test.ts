import { defaultSeasonRules, leagueTypePreset } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { chooseLeagueType } from './choose-league-type.ts';

const seasonId = '01900000-0000-7000-8000-0000000000c1';
const newSeason = { name: 'Fall 2026', slug: 'fall-2026' };
const school = leagueTypePreset('school');

describe('chooseLeagueType', () => {
  it('saves the kind, its word, a new current season and its rules together', async () => {
    const { db, deps, as } = memoryLeagues();
    const result = await chooseLeagueType(
      as(ownerId),
      { type: 'school', leagueVersion: 3, seasonId: null, seasonVersion: null, newSeason },
      deps,
    );
    expect(result).toEqual({ ok: true, value: { seasonId: 'season-1' } });
    expect(db.state.seasons).toMatchObject([
      { id: 'season-1', slug: 'fall-2026', isCurrent: true, rules: school.seasonRules },
    ]);
    expect(db.state.wording?.division).toEqual(school.divisionWord);
    expect(db.state.setup?.type).toBe('school');
    expect(db.state.activity.map((a) => a.action)).toEqual([
      'leagues.create_season',
      'leagues.set_current_season',
      'leagues.choose_type',
    ]);
  });

  it('reuses the season an unfinished try made, never "slug taken" (fix 1, M3)', async () => {
    const { db, deps, as } = memoryLeagues({
      seasons: [
        { id: seasonId, programId: 'program-default', slug: 'fall-2026', isCurrent: false },
      ],
    });
    const result = await chooseLeagueType(
      as(ownerId),
      { type: 'youth', leagueVersion: 3, seasonId: null, seasonVersion: null, newSeason },
      deps,
    );
    expect(result).toEqual({ ok: true, value: { seasonId } });
    expect(db.state.seasons).toHaveLength(1);
    expect(db.state.seasons[0]).toMatchObject({
      isCurrent: true,
      rules: leagueTypePreset('youth').seasonRules,
    });
  });

  it('refused at the rules (the season changed meanwhile), saves neither kind nor word', async () => {
    const { db, deps, as } = memoryLeagues({
      seasons: [
        {
          id: seasonId,
          programId: 'program-default',
          slug: 'one',
          isCurrent: true,
          rules: defaultSeasonRules(),
          version: 5,
        },
      ],
    });
    const result = await chooseLeagueType(
      as(ownerId),
      { type: 'school', leagueVersion: 3, seasonId, seasonVersion: 4, newSeason },
      deps,
    );
    expect(result).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    expect(db.state.wording?.division).toBeUndefined();
    expect(db.state.setup?.type ?? null).toBeNull();
    expect(db.state.seasons[0]?.rules).toEqual(defaultSeasonRules());
    expect(db.state.league?.version).toBe(3);
  });

  it('refuses a league version, or a current season, other than the ones the screen read', async () => {
    const { db, deps, as } = memoryLeagues({
      seasons: [{ id: seasonId, programId: 'program-default', slug: 'one', isCurrent: true }],
    });
    const stale = { type: 'school', seasonVersion: null, newSeason } as const;
    expect(
      await chooseLeagueType(as(ownerId), { ...stale, leagueVersion: 2, seasonId }, deps),
    ).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    expect(
      await chooseLeagueType(as(ownerId), { ...stale, leagueVersion: 3, seasonId: null }, deps),
    ).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    expect(db.state.activity).toEqual([]);
  });

  it('before set-up keeps a word the admin typed (fix 2, M2)', async () => {
    const { db, deps, as } = memoryLeagues();
    db.state.wording = { division: { one: 'Pool', many: 'Pools' } };
    const result = await chooseLeagueType(
      as(ownerId),
      { type: 'recreational', leagueVersion: 3, seasonId: null, seasonVersion: null, newSeason },
      deps,
    );
    expect(result).toMatchObject({ ok: true });
    expect(db.state.wording?.division).toEqual({ one: 'Pool', many: 'Pools' });
    expect(db.state.setup?.type).toBe('recreational');
  });
});
