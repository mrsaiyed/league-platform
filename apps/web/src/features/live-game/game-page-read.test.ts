// A game page and its link preview read the game and the league's clock once per request
// (step 2.134, review M3). React's `cache` is stood in for by one memo per "request".
import type { GamePage } from '@srleagues/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const counts = { game: 0, clock: 0, reopen: 0, facts: 0 };
let request = new Map<unknown, Map<string, unknown>>();

vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return {
    ...react,
    cache:
      <A extends readonly unknown[], R>(fn: (...args: A) => R) =>
      (...args: A): R => {
        const memo = request.get(fn) ?? new Map<string, unknown>();
        request.set(fn, memo);
        const key = JSON.stringify(args);
        if (!memo.has(key)) memo.set(key, fn(...args));
        return memo.get(key) as R;
      },
  };
});

const leagueId = '01900000-0000-7000-8000-000000000001';
const gameId = '01900000-0000-7000-8000-0000000000a1';
const page = {
  game: {
    id: gameId,
    seasonId: 's1',
    status: 'forfeit',
    startsAt: null,
    finalizedAt: null,
    beingCorrected: null,
    correctedOn: null,
  },
  scoreboard: { away: { name: 'Bears', score: 0 }, home: { name: 'Hawks', score: 20 } },
} as unknown as GamePage;

vi.mock('@srleagues/core', async (original) => ({
  ...(await original<typeof import('@srleagues/core')>()),
  readGamePage: async () => {
    counts.game += 1;
    return { ok: true, value: page };
  },
  readGameSnapshot: async () => ({ ok: true, value: { gameId } }),
}));

vi.mock('../../server/container.ts', () => ({
  webPorts: async () => ({
    tracker: {
      clock: { now: () => '2026-11-30T12:00:00Z' },
      gameReadsOf: async (_: string, read: (reads: object) => Promise<unknown>) =>
        read({ store: {}, audience: 'public', policy: {} }),
    },
    publicSchedule: {
      clockOf: async () => {
        counts.clock += 1;
        return { now: '2026-11-30T12:00:00Z', today: '2026-11-30', timeZone: 'UTC' };
      },
      reopenMinutesOf: async () => {
        counts.reopen += 1;
        return 30;
      },
      gameFactsOf: async () => {
        counts.facts += 1;
        return undefined;
      },
    },
  }),
}));

vi.mock('../../server/load-league-page.ts', () => ({
  leagueView: async () => ({
    context: { league: { id: leagueId, slug: 'north-valley', status: 'active' } },
  }),
}));

vi.mock('../../server/league-site.ts', () => ({
  siteOfThisRequest: async () => ({ name: 'North Valley League' }),
}));

const { gamePreview } = await import('./game-preview.ts');
const { gamePageReadOf } = await import('./game-page-read.ts');

beforeEach(() => {
  request = new Map();
  Object.assign(counts, { game: 0, clock: 0, reopen: 0, facts: 0 });
});

describe('a game page and its preview share one read (review M3)', () => {
  it('reads the game and the clock once for the preview and the page together', async () => {
    const shown = await gamePreview('north-valley', gameId);
    const read = await gamePageReadOf(leagueId, gameId);
    expect(read?.page).toBe(page);
    expect(counts).toEqual({ game: 1, clock: 1, reopen: 1, facts: 1 });
    expect(shown.title).toEqual({ absolute: 'Bears at Hawks · North Valley League' });
    expect(shown.description).toBe(
      'Bears at Hawks was decided by forfeit. A game of North Valley League.',
    );
  });

  it('reads again in the next request: nothing is kept between requests', async () => {
    await gamePageReadOf(leagueId, gameId);
    request = new Map();
    await gamePageReadOf(leagueId, gameId);
    expect(counts.game).toBe(2);
  });
});
