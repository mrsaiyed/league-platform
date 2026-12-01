// What the admin's home lists (step 2.129, part 1). The areas each role has are written by
// hand here, never taken from core's declaration.
import { describe, expect, it } from 'vitest';
import {
  firstSteps,
  schedulePublished,
  seasonTally,
  todoCountText,
  todoLines,
  walkUpsAsked,
  type LeagueStart,
  type TodoCounts,
} from './admin-home.ts';

const everything: TodoCounts = {
  'needs-result': 2,
  'no-time': 1,
  unpublished: 3,
  postponed: 1,
  'walk-ups': 4,
};

describe('the home’s "To do"', () => {
  it('lists every kind with something waiting, in order, for an owner', () => {
    const owner = ['teams', 'schedule', 'games', 'season', 'settings', 'people'] as const;
    expect(todoLines(everything, owner)).toEqual([
      { kind: 'needs-result', count: 2 },
      { kind: 'no-time', count: 1 },
      { kind: 'unpublished', count: 3 },
      { kind: 'postponed', count: 1 },
      { kind: 'walk-ups', count: 4 },
    ]);
  });

  it('leaves out a kind with nothing waiting, and one whose read was refused', () => {
    const lines = todoLines({ ...everything, 'no-time': 0, unpublished: null }, [
      'schedule',
      'games',
    ]);
    expect(lines.map((l) => l.kind)).toEqual(['needs-result', 'postponed']);
  });

  it('shows each role only the lines whose screen it has', () => {
    // A person with Games and not Schedule: no schedule lines, though the reads gave counts;
    // "postponed" is Games' line, since its button lands on Games (step 2.129 fix 1).
    expect(todoLines(everything, ['games']).map((l) => l.kind)).toEqual([
      'needs-result',
      'postponed',
    ]);
    // A registrar (People only): the walk-up players only, when the read gave a count.
    expect(todoLines(everything, ['people'])).toEqual([{ kind: 'walk-ups', count: 4 }]);
    // A role that may not see ages is given no walk-ups by the read (an empty list): none.
    expect(todoLines({ ...everything, 'walk-ups': 0 }, ['people'])).toEqual([]);
    // Schedule without Games: no "Needs a result".
    expect(todoLines(everything, ['schedule']).map((l) => l.kind)).toEqual([
      'no-time',
      'unpublished',
    ]);
    // A scheduler (Teams, Schedule, Games; no People): no walk-up line, though counted.
    expect(todoLines(everything, ['teams', 'schedule', 'games']).map((l) => l.kind)).not.toContain(
      'walk-ups',
    );
  });
});

describe('the home’s "This season"', () => {
  it('counts results and forfeits played, of every game not cancelled, undated ones too', () => {
    const games = [
      { status: 'final' },
      { status: 'forfeit' },
      { status: 'scheduled' },
      { status: 'live' },
      { status: 'postponed' },
      { status: 'cancelled' },
    ];
    expect(seasonTally(games, 2)).toEqual({ played: 2, total: 7 });
    expect(seasonTally([], 0)).toEqual({ played: 0, total: 0 });
  });
});

describe('the home’s first-time list', () => {
  const all = ['teams', 'schedule', 'games', 'season', 'settings'] as const;
  const fresh: LeagueStart = { leaguePublished: false, season: null };

  it('lists every step unticked for a league with nothing', () => {
    expect(firstSteps(fresh, all)).toEqual([
      { kind: 'publish-league', done: false },
      { kind: 'settle-season', done: false },
      { kind: 'add-teams', done: false },
      { kind: 'build-schedule', done: false },
      { kind: 'show-season', done: false },
      { kind: 'publish-schedule', done: false },
    ]);
  });

  it('ticks each step as it is done', () => {
    const made: LeagueStart = {
      leaguePublished: true,
      season: { isPublic: false, teams: 4, games: 0, published: false },
    };
    expect(
      firstSteps(made, all)
        ?.filter((s) => s.done)
        .map((s) => s.kind),
    ).toEqual(['publish-league', 'settle-season', 'add-teams']);
    const built: LeagueStart = {
      leaguePublished: true,
      season: { isPublic: true, teams: 4, games: 6, published: false },
    };
    expect(
      firstSteps(built, all)
        ?.filter((s) => !s.done)
        .map((s) => s.kind),
    ).toEqual(['publish-schedule']);
  });

  it('is gone once the season’s schedule is published', () => {
    const live: LeagueStart = {
      leaguePublished: true,
      season: { isPublic: true, teams: 4, games: 6, published: true },
    };
    expect(firstSteps(live, all)).toBeNull();
  });

  it('shows a person only the steps on their screens, and nothing to someone with none', () => {
    expect(firstSteps(fresh, ['schedule', 'games'])?.map((s) => s.kind)).toEqual([
      'build-schedule',
      'publish-schedule',
    ]);
    expect(firstSteps(fresh, ['games', 'people'])).toBeNull();
  });

  it('shows a registrar of a new league, refused the draft, the list and its "Add teams"', () => {
    // The draft read refused (undefined) and no published game visitors can see.
    const published = schedulePublished(undefined, 0);
    expect(published).toBe(false);
    const registrar = ['teams', 'people'] as const;
    const start: LeagueStart = {
      leaguePublished: false,
      season: { isPublic: false, teams: 0, games: 0, published },
    };
    expect(firstSteps(start, registrar)?.map((s) => s.kind)).toEqual(['add-teams']);
    // A season visitors see with published games: no list, refused draft or not.
    expect(schedulePublished(undefined, 3)).toBe(true);
    expect(schedulePublished({ hasRevision: false, publishedGames: 0 }, 3)).toBe(false);
    expect(schedulePublished({ hasRevision: true, publishedGames: 0 }, 0)).toBe(true);
    expect(schedulePublished({ hasRevision: false, publishedGames: 2 }, 0)).toBe(true);
  });
});

describe('the home’s walk-up count', () => {
  it('names up to 100 exactly and says "100+" only above 100, asking for one more', () => {
    expect(walkUpsAsked).toBe(101);
    expect(todoCountText({ kind: 'walk-ups', count: 99 })).toBe('99');
    expect(todoCountText({ kind: 'walk-ups', count: 100 })).toBe('100');
    expect(todoCountText({ kind: 'walk-ups', count: 101 })).toBe('100+');
    expect(todoCountText({ kind: 'needs-result', count: 101 })).toBe('101');
  });
});
