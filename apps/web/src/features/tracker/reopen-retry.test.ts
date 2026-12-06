// Step 2.344: the scoring screen's 5-second Reopen retry runs on the controller's clock
// (T-1075). A real controller, against the real endpoints over the made-up stand-in, ends
// a game; a Reopen meets no connection; the network comes back; moving the controller's
// clock 5 seconds (and not a moment less) asks the league again, and the game is live.
import { describe, expect, it } from 'vitest';
import { games, hawks, bears, liveLeagueId } from '../../server/tracker-endpoints.test-helper.ts';
import { reopenAnswered } from './end-game.ts';
import { endpointNetwork } from './endpoint-network.test-helper.ts';
import { createFetchCommandTransport } from './fetch-command-transport.ts';
import { createFetchGameDoors } from './fetch-game-doors.ts';
import { createFetchTrackerServer } from './fetch-tracker-server.ts';
import { createMemoryQueueStorage } from './memory-queue-storage.ts';
import { keepAskingReopen, reopenAgainMs } from './reopen-retry.ts';
import { createTrackerController, type TapInput } from './tracker-controller.ts';
import { createManualClock, flush } from './tracker-queue.test-helper.ts';

const gameId = games.hawksBears;
const [hawk = ''] = hawks;
let commandNumber = 0;
const newCommandId = () => {
  commandNumber += 1;
  return `01900000-0000-7000-8000-00e8${commandNumber.toString(16).padStart(8, '0')}`;
};

async function endedGame() {
  const network = endpointNetwork();
  const clock = createManualClock();
  const at = { leagueId: liveLeagueId, gameId, fetch: network.fetchAs('scorekeeper') };
  const controller = createTrackerController({
    gameId,
    deviceId: 'tablet-retry',
    storage: createMemoryQueueStorage(),
    clock,
    wallClock: clock.now,
    newCommandId,
    random: () => 1,
    transport: createFetchCommandTransport(at),
    server: createFetchTrackerServer(at),
    doors: createFetchGameDoors(at),
    queue: { reachable: () => network.mode !== 'down' },
  });
  await controller.start();
  const taps: TapInput[] = [
    { type: 'lineup', side: 'home', playerIds: hawks },
    { type: 'lineup', side: 'away', playerIds: bears },
    { type: 'start' },
    { type: 'score', side: 'home', playerId: hawk, points: 2 },
    { type: 'end' },
  ];
  for (const input of taps) {
    const result = await controller.tap(input);
    if (!result.ok) throw new Error(`tap not taken: ${JSON.stringify(result)}`);
  }
  await controller.idle();
  return { network, clock, controller };
}

describe('the Reopen retry (step 2.344, point 7 of the two doors)', () => {
  it('is 5 seconds', () => {
    // Written by hand: the screen's sentence says "every few seconds" of this.
    expect(reopenAgainMs).toBe(5_000);
  });

  it('a Reopen that met no connection is tried again when the controller’s clock moves 5 seconds', async () => {
    const { network, clock, controller } = await endedGame();
    expect(controller.status().game?.status).toBe('final');
    const reason = 'End game tapped by mistake';

    network.mode = 'down';
    const first = await controller.reopen(reason);
    expect(reopenAnswered(first, false)).toBe('keep-trying');
    expect(controller.status().game?.status).toBe('final');

    let asked = 0;
    let stopped = false;
    const answers: unknown[] = [];
    const stop = keepAskingReopen({
      after: controller.after,
      stands: () => true,
      ask: () => {
        asked += 1;
        void controller.reopen(reason).then((answer) => answers.push(answer));
      },
      stopped: () => {
        stopped = true;
      },
    });
    network.mode = 'up';
    const reopensBefore = network.reached.filter((r) => r.endsWith('reopen')).length;

    await clock.advance(reopenAgainMs - 1);
    expect(asked).toBe(0);
    await clock.advance(1);
    expect(asked).toBe(1);
    // Let the request go and come back on the same clock (its timeouts are on it too).
    for (let i = 0; i < 5 && answers.length === 0; i += 1) await flush();
    expect(answers).toEqual([{ ok: true }]);
    expect(network.reached.filter((r) => r.endsWith('reopen')).length).toBe(reopensBefore + 1);
    expect(controller.status().game?.status).toBe('live');

    // Asked again 5 seconds later while it stands; stopped, nothing more is asked.
    await clock.advance(reopenAgainMs);
    expect(asked).toBe(2);
    stop();
    await clock.advance(reopenAgainMs * 3);
    expect(asked).toBe(2);
    expect(stopped).toBe(false);
  });

  it('asks nothing once the Reopen no longer stands, and says it stopped', async () => {
    const clock = createManualClock();
    let asked = 0;
    let stands = true;
    let stopped = 0;
    keepAskingReopen({
      after: clock.after,
      stands: () => stands,
      ask: () => {
        asked += 1;
      },
      stopped: () => {
        stopped += 1;
      },
    });
    await clock.advance(reopenAgainMs);
    expect(asked).toBe(1);
    stands = false;
    await clock.advance(reopenAgainMs);
    expect([asked, stopped]).toEqual([1, 1]);
    await clock.advance(reopenAgainMs * 4);
    expect([asked, stopped]).toEqual([1, 1]);
    expect(clock.pending()).toBe(0);
  });
});
