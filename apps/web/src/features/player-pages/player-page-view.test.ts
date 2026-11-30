// A player's page turned into words (step 2.131): the heading names the player and their
// newest season's teams with the number, each final game is one line that links its game,
// with its day in the league's own time zone (a game at 02:30 UTC on Nov 4 was played on
// Nov 3 in Chicago), the opponent, home or away, the result and the statistics, and the
// totals tables show a dash for a statistic never recorded. No row key holds a person's or game's id.
import type { PlayerPage } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { playerPageView } from './player-page-view.ts';

const gameA = '01900000-0000-7000-8000-0000000b0001';
const gameB = '01900000-0000-7000-8000-0000000b0002';
const personId = '01900000-0000-7000-8000-00000000f001';

const entry = (total: number, gamesRecorded: number) => ({
  total,
  gamesRecorded,
  average: gamesRecorded === 0 ? 0 : total / gamesRecorded,
});

const page: PlayerPage = {
  personId,
  name: { text: 'Morgan Example', hiddenBecause: null, number: null },
  seasons: [
    {
      seasonId: 's2',
      seasonName: 'Winter Season',
      statKeys: ['points', 'fouls'],
      teams: [{ teamId: 't1', name: 'Lakeside Herons', slug: 'herons', number: '4' }],
      games: [
        {
          gameId: gameA,
          startsAt: '2026-11-04T02:30:00Z',
          teamId: 't1',
          home: true,
          opponentTeamId: 't2',
          opponentName: 'Lakeside Otters',
          teamScore: 52,
          opponentScore: 40,
          seconds: 1200,
          stats: { points: 10 },
        },
        {
          gameId: gameB,
          startsAt: null,
          teamId: 't1',
          home: false,
          opponentTeamId: 't3',
          opponentName: null,
          teamScore: 30,
          opponentScore: 31,
          seconds: null,
          stats: { points: 9, fouls: 2 },
        },
      ],
      totals: {
        gamesPlayed: 2,
        seconds: entry(1200, 1),
        stats: { points: entry(19, 2), fouls: entry(2, 1) },
      },
    },
    {
      seasonId: 's1',
      seasonName: 'Fall Season',
      statKeys: ['points'],
      teams: [{ teamId: 't9', name: 'Lakeside Pines', slug: 'pines', number: null }],
      games: [],
      totals: { gamesPlayed: 0, seconds: entry(0, 0), stats: {} },
    },
  ],
  career: {
    gamesPlayed: 2,
    seconds: entry(1200, 1),
    stats: { points: entry(19, 2), fouls: entry(2, 1) },
    statKeys: ['points', 'fouls'],
  },
};

const view = playerPageView(page, (game) => `/lakeside/games/${game}`, 'America/Chicago');

describe("a player's page in words (step 2.131)", () => {
  it('names the player and the newest season’s team with the number', () => {
    expect(view.name).toBe('Morgan Example');
    expect(view.sub).toBe('Lakeside Herons, number 4');
    expect(view.seasons.map((s) => s.title)).toEqual(['Winter Season', 'Fall Season']);
    expect(view.seasons.map((s) => s.teams)).toEqual(['Lakeside Herons', 'Lakeside Pines']);
  });

  it('gives one line per final game, linking its game', () => {
    const games = view.seasons[0]?.games;
    expect(games?.rows.map((row) => row.href)).toEqual([
      `/lakeside/games/${gameA}`,
      `/lakeside/games/${gameB}`,
    ]);
    expect(games?.rows.map((row) => row.cells)).toEqual([
      {
        date: 'Nov 3, 2026',
        game: 'vs Lakeside Otters',
        result: 'W 52–40',
        minutes: 20,
        points: 10,
        fouls: null,
      },
      {
        date: null,
        game: 'at a team no longer listed',
        result: 'L 30–31',
        minutes: null,
        points: 9,
        fouls: 2,
      },
    ]);
    expect(games?.columns.map((c) => c.key)).toEqual([
      'date',
      'game',
      'result',
      'minutes',
      'points',
      'fouls',
    ]);
  });

  it('says so when a season has no final game, and shows no number never recorded', () => {
    expect(view.seasons[1]?.games).toBeNull();
    expect(view.seasons[1]?.gamesNone).toBe('No final games for this season yet.');
    expect(view.seasons[1]?.totals.rows.map((row) => row.cells)).toEqual([
      { what: 'Totals', games: 0, minutes: null, points: null },
      { what: 'Per game', games: null, minutes: null, points: null },
    ]);
  });

  it('adds up the season and the career, totals and averages', () => {
    expect(view.seasons[0]?.totals.rows.map((row) => row.cells)).toEqual([
      { what: 'Totals', games: 2, minutes: '20', points: '19', fouls: '2' },
      { what: 'Per game', games: null, minutes: '20.0', points: '9.5', fouls: '2.0' },
    ]);
    expect(view.career.rows.map((row) => row.cells.points)).toEqual(['19', '9.5']);
    expect(view.career.note).not.toBeNull();
  });

  it('shows the number in place of a hidden name, and keys no row by an id', () => {
    const hidden = playerPageView(
      { ...page, name: { text: null, hiddenBecause: null, number: '4' } },
      (game) => `/lakeside/games/${game}`,
      'UTC',
    );
    expect(hidden.name).not.toContain('Morgan');
    expect(hidden.name).toContain('4');
    const keys = [
      ...view.seasons.flatMap((s) => [
        s.key,
        ...(s.games?.rows ?? []).map((r) => r.id),
        ...s.totals.rows.map((r) => r.id),
      ]),
      ...view.career.rows.map((r) => r.id),
    ];
    for (const key of keys) {
      expect(key).not.toContain(gameA);
      expect(key).not.toContain(personId);
    }
  });
});
