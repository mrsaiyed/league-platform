// The real service's code fetched when first used (step 2.116, T-996): what a page sees
// before it comes, if it never comes, and once it has.
import { describe, expect, it } from 'vitest';
import type { LiveConnection, LiveSubscriber } from './live-subscriber.ts';
import { laterSubscriber } from './live-service-on-page.ts';

const league = '0192f000-0000-7000-8000-0000000000aa';
const game = '0192f000-0000-7000-8000-000000000001';
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('laterSubscriber', () => {
  it('says "unavailable" when the code cannot be had, and tries again on the next listen', async () => {
    let tries = 0;
    const subscriber = laterSubscriber(() => {
      tries += 1;
      return Promise.reject(new Error('offline'));
    });
    const states: LiveConnection[] = [];
    subscriber.subscribeGame(league, game, {
      onMessage: () => {},
      onConnection: (s) => void states.push(s),
    });
    await settle();
    expect(states).toEqual(['unavailable']);
    subscriber.subscribeLeagueScores(league, { onMessage: () => {} });
    await settle();
    expect(tries).toBe(2);
  });

  it('hands the channel to the real subscriber once its code comes, loading it once', async () => {
    let loads = 0;
    const opened: string[] = [];
    let closed = 0;
    const real: LiveSubscriber = {
      subscribeGame: (_l, g) => {
        opened.push(g);
        return { close: () => void (closed += 1) };
      },
      subscribeLeagueScores: (l) => {
        opened.push(l);
        return { close: () => void (closed += 1) };
      },
    };
    const subscriber = laterSubscriber(async () => {
      loads += 1;
      return real;
    });
    const one = subscriber.subscribeGame(league, game, { onMessage: () => {} });
    const two = subscriber.subscribeLeagueScores(league, { onMessage: () => {} });
    expect(opened).toEqual([]);
    await settle();
    expect(opened).toEqual([game, league]);
    expect(loads).toBe(1);
    one.close();
    two.close();
    expect(closed).toBe(2);
  });
});
