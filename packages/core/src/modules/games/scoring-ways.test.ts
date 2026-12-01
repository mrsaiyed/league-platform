import { describe, expect, it } from 'vitest';
import { liveFromOf, scoringWays } from './scoring-ways.ts';

const liveFrom = '2026-12-01';
const at = (
  status: string,
  day: string,
  {
    startsAt = `${day}T18:00:00Z` as string | null,
    hasPlays = false,
    opened = false,
  }: { startsAt?: string | null; hasPlays?: boolean; opened?: boolean } = {},
) => ({ status, day, startsAt, hasPlays, scoringOpened: hasPlays || opened });
const ways = (game: ReturnType<typeof at>, from = liveFrom) => scoringWays(game, from);

describe('scoringWays (S-222, T-843, T-851)', () => {
  it('offers both ways on a game of today and of a day ahead', () => {
    expect(ways(at('scheduled', liveFrom))).toEqual({ live: true, fill: true });
    expect(ways(at('scheduled', '2026-12-05'))).toEqual({ live: true, fill: true });
  });

  it('offers only Fill in stats on a game still to play, not under way, whose day has passed', () => {
    expect(ways(at('scheduled', '2026-11-30'))).toEqual({ live: false, fill: true });
  });

  it('keeps Live, and only Live, on a game whose line-ups were set, whatever the clock says (H1)', () => {
    expect(ways(at('scheduled', '2026-11-28', { hasPlays: true }))).toEqual({
      live: true,
      fill: false,
    });
  });

  it('keeps Live on a game whose scoring session was opened, with Fill in stats as before', () => {
    expect(ways(at('scheduled', '2026-11-28', { opened: true }))).toEqual({
      live: true,
      fill: true,
    });
  });

  it('offers both ways on a game with no date yet', () => {
    expect(ways(at('scheduled', '', { startsAt: null }))).toEqual({ live: true, fill: true });
  });

  it('keeps Live alone on a game being played, even one started on an earlier day (S-46)', () => {
    expect(ways(at('live', '2026-11-30'))).toEqual({ live: true, fill: false });
  });

  it('offers neither on a game over, put off or called off', () => {
    for (const status of ['final', 'forfeit', 'postponed', 'cancelled']) {
      expect(ways(at(status, liveFrom))).toEqual({ live: false, fill: false });
    }
  });
});

describe('liveFromOf: a day passes at 06:00 the next morning (T-851)', () => {
  it('is yesterday until 06:00, then today', () => {
    expect(liveFromOf('2026-12-02T00:30')).toBe('2026-12-01');
    expect(liveFromOf('2026-12-02T05:59:59')).toBe('2026-12-01');
    expect(liveFromOf('2026-12-02T06:00')).toBe('2026-12-02');
    expect(liveFromOf('2026-12-02T23:59')).toBe('2026-12-02');
    expect(liveFromOf('2026-03-01T03:00')).toBe('2026-02-28');
  });

  it('lets a late game first opened at 00:30 go Live, and not one opened after 06:00', () => {
    const late = at('scheduled', '2026-12-01');
    expect(ways(late, liveFromOf('2026-12-02T00:30')).live).toBe(true);
    expect(ways(late, liveFromOf('2026-12-02T06:00')).live).toBe(false);
  });
});
