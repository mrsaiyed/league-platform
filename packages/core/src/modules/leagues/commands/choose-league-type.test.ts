import { defaultSeasonRules, leagueTypePreset, type SeasonRules } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../../games/index.ts';
import { leagueTypeChanges } from '../league-type-changes.ts';
import { memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { makeSetupDivisions } from './make-setup-divisions.ts';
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

  it("never empties the season's named statistics a kind does not name (fix 3, H1)", async () => {
    const rules: SeasonRules = {
      ...school.seasonRules,
      clock: { ...school.seasonRules.clock, mercyLead: 20 },
    };
    const statKeys = ['minutes', 'twoPointersMade'];
    expect(leagueTypeChanges({ rules, statKeys, wording: {} }, 'school')).toEqual([
      { section: 'words', field: 'division', now: null, after: school.divisionWord?.one },
      { section: 'game', field: 'mercyLead', now: 20, after: null },
    ]);
    const { db, deps, as } = memoryLeagues({
      seasons: [
        {
          id: seasonId,
          programId: 'program-default',
          slug: 'one',
          isCurrent: true,
          rules,
          statKeys,
          version: 2,
        },
      ],
    });
    const result = await chooseLeagueType(
      as(ownerId),
      { type: 'school', leagueVersion: 3, seasonId, seasonVersion: 2, newSeason, confirmed: true },
      deps,
    );
    expect(result).toMatchObject({ ok: true });
    expect(db.state.seasons[0]?.rules).toEqual(school.seasonRules);
    expect(db.state.seasons[0]?.statKeys).toEqual(statKeys);
  });

  it('never takes over an archived season, or one with a decided game (fix 3, M3)', async () => {
    const archived = '01900000-0000-7000-8000-0000000000c2';
    const played = '01900000-0000-7000-8000-0000000000c3';
    const { db, deps, as } = memoryLeagues({
      seasons: [
        {
          id: archived,
          programId: 'program-default',
          slug: 'fall-2026',
          isCurrent: false,
          status: 'completed',
          rules: defaultSeasonRules(),
        },
        {
          id: played,
          programId: 'program-default',
          slug: 'fall-2026-2',
          isCurrent: false,
          status: 'active',
          rules: defaultSeasonRules(),
        },
      ],
    });
    db.state.standing.games = [
      {
        id: '01900000-0000-7000-8000-0000000b0001',
        seasonId: played,
        divisionId: null,
        homeTeamId: '01900000-0000-7000-8000-0000000a0001',
        awayTeamId: '01900000-0000-7000-8000-0000000a0002',
        startsAt: '2026-12-01T18:00:00.000Z',
        status: 'final',
        captureMode: 'final',
        homeScore: 50,
        awayScore: 40,
        overtimePeriods: null,
        format: null,
        finalizedAt: '2026-12-01T20:00:00.000Z',
        binned: false,
        version: 1,
      } satisfies GameRecord,
    ];
    const result = await chooseLeagueType(
      as(ownerId),
      { type: 'school', leagueVersion: 3, seasonId: null, seasonVersion: null, newSeason },
      deps,
    );
    const made = db.state.seasons.find((season) => season.slug === 'fall-2026-3');
    expect(made).toMatchObject({ name: 'Fall 2026', isCurrent: true });
    expect(result).toEqual({ ok: true, value: { seasonId: made?.id } });
    for (const kept of [archived, played]) {
      expect(db.state.seasons.find((season) => season.id === kept)).toMatchObject({
        isCurrent: false,
        rules: defaultSeasonRules(),
      });
    }
  });

  it('the divisions screen sent no season adds nothing to an archived one (fix 3, M3)', async () => {
    const archived = '01900000-0000-7000-8000-0000000000c2';
    const { db, deps, as } = memoryLeagues({
      seasons: [
        {
          id: archived,
          programId: 'program-default',
          slug: 'fall-2026',
          isCurrent: false,
          status: 'completed',
        },
      ],
    });
    const result = await makeSetupDivisions(
      as(ownerId),
      { seasonId: null, newSeason, names: ['Conference 1'] },
      deps,
    );
    expect(result).toMatchObject({ ok: true });
    const made = db.state.seasons.find((season) => season.slug === 'fall-2026-2');
    expect(made?.isCurrent).toBe(true);
    expect(db.state.divisions.map((d) => d.seasonId)).toEqual([made?.id]);
    expect(db.state.seasons.find((season) => season.id === archived)?.isCurrent).toBe(false);
  });
});
