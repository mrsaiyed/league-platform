// Step 2.116: a game's page following the game on the real service's live updates, in a real
// browser against the web app on its made-up stand-in in the shape it has on the real
// service (APP_ENV=test, LOCAL_LIVE_SERVICE=on: the page carries the service's mark and
// connect-src, T-996). Nothing leaves this computer: the service's address is a made-up
// `.test` name, and this test answers its WebSocket inside the browser (Playwright's
// routeWebSocket) as a fake provider, speaking the service's Realtime protocol and handing
// on each message the app's own local hub sends for that channel. Every team and player is
// made up. Builds the app first unless given --no-build.
//
// - a play recorded by the scorekeeper reaches two open game pages within 2 seconds, over
//   the service's WebSocket and not the local hub's address;
// - the page joins only its game's channel, and sends nothing but joining, leaving and the
//   heartbeat (a browser cannot publish, T-120);
// - when the service refuses the channel, the page asks for the snapshot every 5 seconds
//   and still shows each play (T-119).
import { randomUUID } from 'node:crypto';
import {
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';

const failures = [];
const checked = [];
const note = (label, ok, detail = '') => {
  checked.push(label);
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};
const step = async (name, run) => {
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${whatWentWrong(error)}`);
  }
};

// The made-up league, game and players (apps/web/src/server/stand-in-ports.ts and
// stand-in-games.ts): North Valley's live game, Hawks (team 3) at home to Bears (team 4).
const leagueId = '01900000-0000-7000-8000-000000000001';
const gameId = '01900000-0000-7000-8000-006a00000002';
const player = (team, n) =>
  `01900000-0000-7000-8000-${(0x70 + team).toString(16).padStart(4, '0')}${n
    .toString(16)
    .padStart(8, '0')}`;
const hawks = [1, 2, 3, 4, 5].map((n) => player(3, n));
const bears = [1, 2, 3, 4, 5].map((n) => player(4, n));
const gamePage = `/north-valley/games/${gameId}`;
const api = `/api/v1/leagues/${leagueId}/games/${gameId}`;
// stand-in-ports.ts, madeUpLiveService: never a real address.
const serviceHost = 'live-service.example.test';
const gameChannel = `league:${leagueId}:game:${gameId}`;

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

let server;
let browser;
const origin = `http://localhost:${await freePort()}`;

if (built) {
  server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    LOCAL_LIVE_SERVICE: 'on',
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

/** The scorekeeper's tracker, as plain requests to its endpoints (step 2.32). */
function scorekeeper() {
  let sessionId;
  let sequence = 0;
  const post = async (path, body) => {
    const answer = await fetch(origin + api + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'srl_session=local-scorekeeper-token',
        origin,
      },
      body: JSON.stringify(body),
    });
    const text = await answer.text();
    if (!answer.ok) throw new Error(`${path} answered ${answer.status}: ${text.slice(0, 200)}`);
    return JSON.parse(text);
  };
  return {
    open: async () => {
      const reply = await post('/session', { type: 'open', deviceId: 'browser-test-tablet' });
      sessionId = reply.sessionId;
      if (typeof sessionId !== 'string') throw new Error(`no session: ${JSON.stringify(reply)}`);
    },
    tap: async (...inputs) => {
      const reply = await post('/commands', {
        protocolVersion: 1,
        sessionId,
        commands: inputs.map((input) => ({ commandId: randomUUID(), at: Date.now(), input })),
      });
      const refused = reply.results.filter((r) => r.status !== 'accepted');
      if (refused.length > 0) throw new Error(`refused: ${JSON.stringify(refused)}`);
      sequence = reply.sequence;
      return sequence;
    },
    sequence: () => sequence,
  };
}

/**
 * Hands on each message the local hub sends on `channel` (server-sent events, `update`)
 * until `signal` aborts. Resolves once the hub's answer has started.
 */
async function relayFromHub(channel, signal, hand) {
  const answer = await fetch(`${origin}/api/v1/live?channel=${encodeURIComponent(channel)}`, {
    headers: { accept: 'text/event-stream' },
    signal,
  });
  if (!answer.ok || answer.body === null) throw new Error(`the hub answered ${answer.status}`);
  void (async () => {
    const decoder = new TextDecoder();
    let held = '';
    try {
      for await (const chunk of answer.body) {
        held += decoder.decode(chunk, { stream: true });
        let end;
        while ((end = held.indexOf('\n\n')) >= 0) {
          const block = held.slice(0, end);
          held = held.slice(end + 2);
          const lines = block.split('\n');
          const event = lines
            .find((l) => l.startsWith('event:'))
            ?.slice(6)
            .trim();
          const data = lines
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trimStart())
            .join('\n');
          if (event === 'update' && data !== '') hand(JSON.parse(data));
        }
      }
    } catch (error) {
      if (!signal.aborted) failures.push(`the hub's stream broke: ${whatWentWrong(error)}`);
    }
  })();
}

/**
 * The fake provider: answers the service's WebSocket in the browser. `refuse` turns every
 * join down. Records every frame the page sends, and each socket's address.
 */
async function fakeService(context, { refuse = false } = {}) {
  const seen = { sockets: [], frames: [], relays: [] };
  await context.routeWebSocket(`wss://${serviceHost}/**`, (ws) => {
    seen.sockets.push(ws.url());
    const relays = new Map();
    ws.onMessage((text) => {
      const frame = JSON.parse(String(text));
      seen.frames.push(frame);
      const reply = (status) =>
        ws.send(
          JSON.stringify({
            topic: frame.topic,
            event: 'phx_reply',
            payload: { status, response: {} },
            ref: frame.ref,
          }),
        );
      if (frame.event === 'heartbeat') return reply('ok');
      if (frame.event === 'phx_leave') {
        relays.get(frame.topic)?.abort();
        relays.delete(frame.topic);
        return reply('ok');
      }
      if (frame.event !== 'phx_join') return;
      if (refuse) return reply('error');
      const name = frame.topic.replace(/^realtime:/, '');
      const stop = new AbortController();
      relays.set(frame.topic, stop);
      seen.relays.push(name);
      relayFromHub(name, stop.signal, (message) =>
        ws.send(
          JSON.stringify({
            topic: frame.topic,
            event: 'broadcast',
            payload: { type: 'broadcast', event: 'update', payload: message },
            ref: null,
          }),
        ),
      )
        .then(() => reply('ok'))
        .catch((error) => {
          failures.push(`relaying ${name}: ${whatWentWrong(error)}`);
          reply('error');
        });
    });
    ws.onClose(() => {
      for (const stop of relays.values()) stop.abort();
    });
  });
  return seen;
}

const showsSequence = (page, sequence, timeout) =>
  page.waitForFunction(
    (n) => Number(document.querySelector('[data-live-sequence]')?.dataset.liveSequence) >= n,
    sequence,
    { timeout },
  );

/** A viewer's screen on the game, with the fake service answering its WebSocket. */
async function viewer(options) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const seen = await fakeService(context, options);
  const page = await context.newPage();
  const hub = [];
  const snapshots = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/live')) hub.push(request.url());
    if (request.url().includes(`${api}/snapshot`)) snapshots.push(Date.now());
  });
  await page.goto(origin + gamePage);
  await page.locator('main').first().waitFor();
  return { context, page, seen, hub, snapshots };
}

if (browser) {
  const keeper = scorekeeper();
  await step('the scorekeeper opens the game and tips off', async () => {
    await keeper.open();
    await keeper.tap(
      { type: 'lineup', side: 'home', playerIds: hawks },
      { type: 'lineup', side: 'away', playerIds: bears },
      { type: 'start' },
    );
  });

  await step('a play reaches two game pages on the service within 2 seconds', async () => {
    const first = await viewer();
    const second = await viewer();
    try {
      // Found and read in one in-page step: the mark, as the server wrote it.
      const mark = await first.page.evaluate(() => {
        const element = document.getElementById('live-service');
        return element === null
          ? null
          : { url: element.dataset.url, key: element.dataset.key, hidden: element.hidden };
      });
      note(
        'the game page carries the service mark, hidden',
        mark?.url === `https://${serviceHost}` && mark.hidden === true,
        JSON.stringify(mark),
      );
      for (const screen of [first, second]) {
        await screen.page.locator('[data-live-connection="open"]').waitFor({ timeout: 10_000 });
      }
      await showsSequence(second.page, keeper.sequence(), 5_000);
      const before = Date.now();
      const sequence = await keeper.tap({
        type: 'score',
        side: 'home',
        playerId: hawks[0],
        points: 3,
      });
      await Promise.all(
        [first, second].map((screen) => showsSequence(screen.page, sequence, 5_000)),
      );
      const took = Date.now() - before;
      note('the play reached both screens within 2 seconds', took <= 2_000, `${took} ms`);
      for (const [label, screen] of [
        ['first', first],
        ['second', second],
      ]) {
        note(
          `the ${label} screen listened on the service, one socket`,
          screen.seen.sockets.length === 1 &&
            screen.seen.sockets[0].startsWith(`wss://${serviceHost}/realtime/v1/websocket?`),
          JSON.stringify(screen.seen.sockets),
        );
        note(
          `the ${label} screen never asked the local hub`,
          screen.hub.length === 0,
          screen.hub.join(' '),
        );
        note(
          `the ${label} screen joined its game's channel only`,
          JSON.stringify(screen.seen.relays) === JSON.stringify([gameChannel]),
          JSON.stringify(screen.seen.relays),
        );
        const sent = [...new Set(screen.seen.frames.map((f) => f.event))];
        note(
          `the ${label} screen sent nothing but joining, leaving and the heartbeat`,
          sent.every((e) => ['phx_join', 'phx_leave', 'heartbeat'].includes(e)),
          sent.join(),
        );
      }
    } finally {
      await first.context.close();
      await second.context.close();
    }
  });

  await step('a refused channel falls back to the snapshot every 5 seconds', async () => {
    const screen = await viewer({ refuse: true });
    try {
      await screen.page
        .locator('[data-live-connection="unavailable"]')
        .waitFor({ timeout: 10_000 });
      const from = screen.snapshots.length;
      const sequence = await keeper.tap({ type: 'timeout', side: 'home', seconds: 60 });
      await showsSequence(screen.page, sequence, 7_000);
      note('a play still shows by snapshot', true);
      const asked = screen.snapshots.slice(from);
      const gaps = asked.slice(1).map((at, i) => at - asked[i]);
      note(
        'the snapshot is fetched again about every 5 seconds',
        asked.length >= 1 && gaps.every((gap) => gap >= 4_000 && gap <= 7_000),
        gaps.join(', '),
      );
      note('a refused channel asks the local hub nothing', screen.hub.length === 0);
    } finally {
      await screen.context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Live game on the service browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `Live game on the service browser check passed: ${checked.length} checks in a real browser.`,
);
