// One connection per page to a league's live scores (2.85 review, L2): the home page's two
// lists of games share it, and it closes when the last one stops listening.
import type { GameSnapshot, LeagueScoreMessage } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { LiveConnection } from '../live-updates/index.ts';
import { liveServiceMarkId, liveServiceOnPage, readLiveService } from '../live-updates/index.ts';
import {
  openThrough,
  scoreFromSnapshot,
  sharedLeagueScores,
  subscriberFor,
} from './shared-league-scores.ts';

const league = '01900000-0000-7000-8000-000000000001';
const other = '01900000-0000-7000-8000-000000000002';
const message = (gameId: string): LeagueScoreMessage =>
  ({ gameId, sequence: 1, status: 'live', score: { home: 2, away: 0 } }) as LeagueScoreMessage;

function world() {
  const opened: { leagueId: string; send: (m: LeagueScoreMessage) => void; closed: boolean }[] = [];
  const shared = sharedLeagueScores((leagueId, onMessage) => {
    const connection = { leagueId, send: onMessage, closed: false };
    opened.push(connection);
    return { close: () => void (connection.closed = true) };
  });
  return { opened, shared };
}

describe('the live scores of a league, shared by the lists of a page', () => {
  it('opens one connection for two lists, and both hear every message', () => {
    const { opened, shared } = world();
    const first: string[] = [];
    const second: string[] = [];
    shared.listen(league, (m) => first.push(m.gameId));
    shared.listen(league, (m) => second.push(m.gameId));
    expect(opened).toHaveLength(1);
    opened[0]?.send(message('g1'));
    expect(first).toEqual(['g1']);
    expect(second).toEqual(['g1']);
  });

  it('keeps the connection while one list still listens, and closes it with the last', () => {
    const { opened, shared } = world();
    const heard: string[] = [];
    const stopFirst = shared.listen(league, () => heard.push('first'));
    const stopSecond = shared.listen(league, () => heard.push('second'));
    stopFirst();
    expect(opened[0]?.closed).toBe(false);
    opened[0]?.send(message('g1'));
    expect(heard).toEqual(['second']);
    stopSecond();
    expect(opened[0]?.closed).toBe(true);
    // Stopping twice does nothing more.
    stopSecond();
    stopFirst();
    expect(opened).toHaveLength(1);
  });

  it('opens again for a list that starts after the last one stopped, and one a league', () => {
    const { opened, shared } = world();
    shared.listen(league, () => {})();
    shared.listen(league, () => {});
    expect(opened).toHaveLength(2);
    expect(opened[1]?.closed).toBe(false);
    shared.listen(other, () => {});
    expect(opened.map((o) => o.leagueId)).toEqual([league, league, other]);
  });
});

// Step 2.124 (T-991, T-119): the real service where the page names one, the local hub
// otherwise, and the snapshots asked for every 5 seconds whenever the channel is not open.
describe('which service a page listens to, and asking again while it cannot', () => {
  const gameA = '01900000-0000-7000-8000-00000000000a';
  const gameB = '01900000-0000-7000-8000-00000000000b';
  const score = (gameId: string, sequence: number): LeagueScoreMessage => ({
    gameId,
    sequence,
    sentAt: 1,
    status: 'live',
    score: { home: sequence, away: 0 },
    period: 1,
  });

  /** A fake provider: one connection a league, whose state the test sets; fake timers. */
  function polled() {
    const states: ((state: LiveConnection) => void)[] = [];
    const pushes: ((m: LeagueScoreMessage) => void)[] = [];
    const timers = new Map<number, { run: () => void; ms: number }>();
    let next = 0;
    const asked: string[] = [];
    const answers = new Map<string, LeagueScoreMessage | null>();
    const sight = { hidden: false, comeBack: [] as (() => void)[] };
    const shared = sharedLeagueScores(
      (_leagueId, onMessage, onConnection) => {
        pushes.push(onMessage);
        if (onConnection !== undefined) states.push(onConnection);
        return { close: () => {} };
      },
      {
        fetchScore: async (address) => {
          asked.push(address);
          return answers.get(address) ?? null;
        },
        setTimeout: (run, ms) => {
          next += 1;
          timers.set(next, { run, ms });
          return next;
        },
        clearTimeout: (handle) => void timers.delete(handle as number),
        hidden: () => sight.hidden,
        onVisible: (run) => void sight.comeBack.push(run),
      },
    );
    const tick = async () => {
      const due = [...timers.entries()];
      timers.clear();
      for (const [, timer] of due) timer.run();
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    return { shared, states, pushes, timers, asked, answers, tick, sight };
  }

  it('asks every 5 seconds for each watched game’s snapshot while the channel is not open', async () => {
    const w = polled();
    const heard: LeagueScoreMessage[] = [];
    w.shared.listen(league, (m) => heard.push(m), { [gameA]: '/a', [gameB]: '/b' });
    w.answers.set('/a', score(gameA, 3));
    expect([...w.timers.values()].map((t) => t.ms)).toEqual([5_000]);
    await w.tick();
    expect(w.asked).toEqual(['/a', '/b']);
    expect(heard).toEqual([score(gameA, 3)]);
    // Refused or lost: still asking.
    w.states[0]?.('unavailable');
    await w.tick();
    expect(w.asked).toEqual(['/a', '/b', '/a', '/b']);
  });

  it('asks nothing while the page is out of sight, and asks again when it comes back', async () => {
    const w = polled();
    w.shared.listen(league, () => {}, { [gameA]: '/a' });
    await w.tick();
    expect(w.asked).toEqual(['/a']);
    w.sight.hidden = true;
    await w.tick();
    await w.tick();
    expect(w.asked).toEqual(['/a']);
    expect(w.timers.size).toBe(0);
    w.sight.hidden = false;
    expect(w.sight.comeBack).toHaveLength(1);
    w.sight.comeBack[0]?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(w.asked).toEqual(['/a', '/a']);
    expect(w.timers.size).toBe(1);
  });

  it('stops asking once the channel opens, and asks again when it is lost', async () => {
    const w = polled();
    const heard: LeagueScoreMessage[] = [];
    w.shared.listen(league, (m) => heard.push(m), { [gameA]: '/a' });
    w.states[0]?.('open');
    expect(w.timers.size).toBe(0);
    await w.tick();
    expect(w.asked).toEqual([]);
    // The channel itself carries the score now.
    w.pushes[0]?.(score(gameA, 4));
    expect(heard).toEqual([score(gameA, 4)]);
    w.states[0]?.('unavailable');
    expect(w.timers.size).toBe(1);
    await w.tick();
    expect(w.asked).toEqual(['/a']);
  });

  it('asks for nothing when no list watches a game, and stops with the last list', async () => {
    const w = polled();
    const stop = w.shared.listen(league, () => {});
    expect(w.timers.size).toBe(0);
    const stopWatching = w.shared.listen(league, () => {}, { [gameA]: '/a' });
    expect(w.timers.size).toBe(1);
    stopWatching();
    stop();
    expect(w.timers.size).toBe(0);
  });

  it('asks for at most twelve games in a round', async () => {
    const w = polled();
    const many = Object.fromEntries(Array.from({ length: 20 }, (_, k) => [`game-${k}`, `/g${k}`]));
    w.shared.listen(league, () => {}, many);
    await w.tick();
    expect(w.asked).toHaveLength(12);
    expect(w.asked[0]).toBe('/g0');
  });

  it('reads a snapshot as the league channel’s message, and refuses one it cannot read', () => {
    const snapshot = { ...score(gameA, 7), extra: true } as unknown as GameSnapshot;
    expect(scoreFromSnapshot(snapshot)).toEqual(score(gameA, 7));
    expect(scoreFromSnapshot({ ...snapshot, period: 0 } as GameSnapshot)).toBeNull();
  });

  it('reads the page’s mark of the real service, and nothing that is not sound', () => {
    const page = (attributes: Record<string, string> | null) => ({
      getElementById: (id: string) =>
        attributes === null || id !== liveServiceMarkId
          ? null
          : ({
              getAttribute: (name: string) => attributes[name] ?? null,
            } as unknown as HTMLElement),
    });
    const key = 'sb_publishable_madeUpPublicKey';
    expect(
      liveServiceOnPage(page({ 'data-url': 'https://made-up.example.test', 'data-key': key })),
    ).toEqual({
      url: 'https://made-up.example.test',
      publishableKey: key,
    });
    expect(liveServiceOnPage(page(null))).toBeNull();
    expect(
      liveServiceOnPage(page({ 'data-url': 'http://made-up.example.test', 'data-key': key })),
    ).toBeNull();
    expect(
      liveServiceOnPage(page({ 'data-url': 'https://made-up.example.test', 'data-key': 'no' })),
    ).toBeNull();
    expect(readLiveService('not an address', key)).toBeNull();
  });

  it('listens on the real service where the page names one, on the local hub otherwise', async () => {
    const sockets: string[] = [];
    const sources: string[] = [];
    class FakeSocket {
      constructor(url: string) {
        sockets.push(url);
      }
      send() {}
      close() {}
      addEventListener() {}
    }
    class FakeSource {
      constructor(url: string) {
        sources.push(url);
      }
      close() {}
      addEventListener() {}
    }
    const was = { socket: globalThis.WebSocket, source: globalThis.EventSource };
    Object.assign(globalThis, { WebSocket: FakeSocket, EventSource: FakeSource });
    try {
      const service = {
        url: 'https://made-up.example.test',
        publishableKey: 'sb_publishable_madeUpPublicKey',
      };
      const real = openThrough(() => subscriberFor(service))(league, () => {});
      // The service's code is fetched when first used (step 2.116): no socket before it comes.
      expect(sockets).toEqual([]);
      await expect.poll(() => sockets.length).toBe(1);
      expect(sockets[0]).toMatch(
        /^wss:\/\/made-up\.example\.test\/realtime\/v1\/websocket\?apikey=sb_publishable_madeUpPublicKey&/,
      );
      expect(sources).toEqual([]);
      real.close();
      const local = openThrough(() => subscriberFor(null))(league, () => {});
      expect(sockets).toHaveLength(1);
      expect(sources).toHaveLength(1);
      expect(sources[0]).toContain('/api/v1/live');
      local.close();
      // Closed before the service's code came: no socket is ever opened.
      const early = openThrough(() => subscriberFor(service))(league, () => {});
      early.close();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(sockets).toHaveLength(1);
    } finally {
      Object.assign(globalThis, { WebSocket: was.socket, EventSource: was.source });
    }
  });
});
