import { describe, expect, it } from 'vitest';
import { liveOfferStep } from './live-offer.ts';

const game = '01900000-0000-7000-8000-006a00000002';
const tracker = '/north-valley/score?game=x';
const fill = '/north-valley/admin/games/x';
const retry = {
  open: false,
  key: 'tracker.offerUnknown',
  way: { href: tracker, label: 'tracker.offerRetry' },
};

describe("the tracker's address and the offers read (T-851, M2)", () => {
  it('refuses, with the same address again, when the read fails', () => {
    const failed = { ok: false as const, error: { code: 'not-allowed' } };
    expect(liveOfferStep(failed, game, tracker, fill)).toEqual(retry);
  });

  it('refuses, with the same address again, when the read leaves the game out', () => {
    const other = { gameId: '01900000-0000-7000-8000-006a00000003', live: true };
    expect(liveOfferStep({ ok: true, value: { games: [] } }, game, tracker, fill)).toEqual(retry);
    expect(liveOfferStep({ ok: true, value: { games: [other] } }, game, tracker, fill)).toEqual(
      retry,
    );
  });

  it('opens when "Live" is offered, and sends a passed day to "Fill in stats"', () => {
    const offered = (live: boolean) => ({
      ok: true as const,
      value: { games: [{ gameId: game, live }] },
    });
    expect(liveOfferStep(offered(true), game, tracker, fill)).toEqual({ open: true });
    expect(liveOfferStep(offered(false), game, tracker, fill)).toEqual({
      open: false,
      key: 'tracker.dayPassed',
      way: { href: fill, label: 'admin.games.way.fill' },
    });
  });
});

describe('live stats switched off (step 2.174, S-331)', () => {
  it('says live stats are off, not that the day passed, and sends the game to Games', () => {
    const offered = (live: boolean) => ({
      ok: true as const,
      value: { games: [{ gameId: game, live }], liveStatsOff: true },
    });
    expect(liveOfferStep(offered(false), game, tracker, fill)).toEqual({
      open: false,
      key: 'tracker.liveStatsOff',
      way: { href: fill, label: 'admin.games.way.fill' },
    });
    // A game already under way is still offered "Live" and opens.
    expect(liveOfferStep(offered(true), game, tracker, fill)).toEqual({ open: true });
  });
});
