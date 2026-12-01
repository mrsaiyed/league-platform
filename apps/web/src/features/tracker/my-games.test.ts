import { describe, expect, it } from 'vitest';
import {
  gameNightOrder,
  leagueScores,
  notScoredBecause,
  scoresOnly,
  scoringWaysOf,
} from './my-games.ts';

describe('the scorekeeper’s admin (P4 §4)', () => {
  it('is for those whose only area of the admin is Games', () => {
    expect(scoresOnly(['games'])).toBe(true);
    expect(scoresOnly(['schedule', 'games'])).toBe(false);
    expect(scoresOnly([])).toBe(false);
  });

  // The league's today is the 6th; tonight's game is on it.
  const today = '2026-12-06';
  const tonight = {
    status: 'scheduled',
    scorable: true,
    recording: 'live',
    startsAt: '2026-12-07T01:00:00.000Z',
    day: today,
    hasPlays: false,
    scoringOpened: false,
  } as const;

  it("offers both ways on tonight's game, the main one as it is set to be recorded (S-222, S-245)", () => {
    expect(scoringWaysOf(tonight, today)).toEqual({ live: true, fill: true, main: 'live' });
    for (const recording of ['final-score', 'box-score'] as const) {
      expect(scoringWaysOf({ ...tonight, recording }, today), recording).toEqual({
        live: true,
        fill: true,
        main: 'fill',
      });
    }
    // A game days ahead, and one with no date yet, offer both too.
    expect(scoringWaysOf({ ...tonight, day: '2026-12-09' }, today)?.live).toBe(true);
    expect(scoringWaysOf({ ...tonight, startsAt: null, day: '' }, today)?.live).toBe(true);
  });

  it('offers only Fill in stats once the game’s day has passed, even one set to live', () => {
    expect(scoringWaysOf({ ...tonight, day: '2026-12-05' }, today)).toEqual({
      live: false,
      fill: true,
      main: 'fill',
    });
  });

  it('offers only Live on a game being played, or one whose line-ups are in the tracker', () => {
    const playing = {
      ...tonight,
      status: 'live',
      recording: 'final-score',
      hasPlays: true,
      scoringOpened: true,
    } as const;
    expect(scoringWaysOf(playing, today)).toEqual({ live: true, fill: false, main: 'live' });
    const lineups = { ...tonight, hasPlays: true, scoringOpened: true };
    expect(scoringWaysOf(lineups, today)).toEqual({ live: true, fill: false, main: 'live' });
    // Under way, so "Live" stays whatever the clock says (T-851, review H1).
    expect(scoringWaysOf({ ...lineups, day: '2026-12-01' }, today)).toEqual({
      live: true,
      fill: false,
      main: 'live',
    });
  });

  it('offers nothing on a game decided, put off or called off, or in a league that may not score', () => {
    for (const status of ['final', 'forfeit', 'postponed', 'cancelled']) {
      expect(scoringWaysOf({ ...tonight, status }, today), status).toBeNull();
    }
    expect(scoringWaysOf({ ...tonight, scorable: false }, today)).toBeNull();
  });

  it('scores in a league that is not archived or suspended', () => {
    for (const status of ['live', 'draft']) expect(leagueScores(status)).toBe(true);
    for (const status of ['archived', 'suspended']) expect(leagueScores(status)).toBe(false);
  });

  it('says which of archived or suspended stops the scoring', () => {
    expect(notScoredBecause('live')).toBeNull();
    expect(notScoredBecause('draft')).toBeNull();
    expect(notScoredBecause('archived')).toBe('archived');
    expect(notScoredBecause('suspended')).toBe('suspended');
  });
});

describe('the scorekeeper’s games in game-night order (step 2.33)', () => {
  const game = (id: string, status: string, isToday: boolean) => ({ id, status, isToday });

  it('puts games live now first, then today’s still to play, the days ahead, and finished last', () => {
    // Soonest first, as games.list_my_games gives them.
    const listed = [
      game('today-final', 'final', true),
      game('today-early', 'scheduled', true),
      game('today-live', 'live', true),
      game('today-late', 'scheduled', true),
      game('today-cancelled', 'cancelled', true),
      game('tomorrow', 'scheduled', false),
      game('tomorrow-postponed', 'postponed', false),
      game('next-week', 'scheduled', false),
      game('next-week-forfeit', 'forfeit', false),
    ];
    expect(gameNightOrder(listed).map((g) => g.id)).toEqual([
      'today-live',
      'today-early',
      'today-late',
      'tomorrow',
      'next-week',
      'today-final',
      'today-cancelled',
      'tomorrow-postponed',
      'next-week-forfeit',
    ]);
  });

  it('leaves the list it was given as it was', () => {
    const listed = [game('a', 'final', true), game('b', 'live', true)];
    gameNightOrder(listed);
    expect(listed.map((g) => g.id)).toEqual(['a', 'b']);
  });
});
