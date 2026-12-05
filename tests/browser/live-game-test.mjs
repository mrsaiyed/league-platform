// Step 2.45: a game's page, live, in a real browser against the web app on its made-up
// stand-in (APP_ENV=test). Nothing leaves this computer; every team and player is made up.
// Builds the app first unless given --no-build (npm run test:web:browser builds it once in
// web-exit-test.mjs, then runs this with --no-build).
//
// The made-up scorekeeper scores Hawks v Bears through the tracker's own endpoints while
// viewers watch /north-valley/games/{game} (T6 §6, §11):
// - a play appears on two screens within 2 seconds, and the clock counts down on the device;
// - messages dropped on purpose (the page's live messages are thrown away before the page
//   sees them): the next message shows a gap, and the page recovers by snapshot (T-118);
// - a blocked live connection: the page re-fetches the snapshot every 5 seconds and still
//   shows each play (T-119);
// - the Bears show their players' numbers to their staff only, so none of their names
//   reaches a viewer (S-22); accessibility checks (T-186) and no sideways scrolling at
//   phone width (A-2);
// - a game card on the home and schedule pages opens its game's page; every card is a
//   link, whatever the game's state: from the home page a tap on the live game's card
//   lands on its page with the live board, a coming game's card on its panel, and a
//   postponed game's on a page that says so;
// - a page opened before tip-off of Hawks v Lions, a halves game, says "Half 1" once it
//   starts, and is drawn again with its play-by-play when it starts and with both box
//   scores when it ends.
import { randomUUID } from 'node:crypto';
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';

/** A player's line as text without its minutes ("0:33"), which move with the clock. */
const withoutTime = (row) => (row ?? '').replace(/\d+:\d\d/g, '');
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
const lions = [1, 2, 3, 4, 5].map((n) => player(1, n));
// Hawks v Lions, scheduled for tomorrow and scored live; the made-up owner may score it.
const laterGameId = '01900000-0000-7000-8000-006a00000003';
const bearsNames = ['Sol', 'Tam', 'Uma', 'Vic', 'Wes', 'Xan', 'Bearsley'];
const gamePage = `/north-valley/games/${gameId}`;
const apiOf = (game) => `/api/v1/leagues/${leagueId}/games/${game}`;
const api = apiOf(gameId);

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
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

/** The scorekeeper's tracker, as plain requests to its endpoints (step 2.32). */
function scorekeeper({ game = gameId, token = 'local-scorekeeper-token' } = {}) {
  let sessionId;
  let sequence = 0;
  const post = async (path, body) => {
    const answer = await fetch(origin + apiOf(game) + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: `srl_session=${token}`,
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
    /** Sends taps in one batch; resolves with the game's sequence after them. */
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

const sequenceOf = (page) =>
  page.locator('[data-live-sequence]').getAttribute('data-live-sequence').then(Number);
const connectionOf = (page) =>
  page.locator('[data-live-connection]').getAttribute('data-live-connection');
const showsSequence = (page, sequence, timeout) =>
  page.waitForFunction(
    (n) => Number(document.querySelector('[data-live-sequence]')?.dataset.liveSequence) >= n,
    sequence,
    { timeout },
  );
const homeScore = (page) =>
  page.locator('.ui-scoreboard-side').last().locator('.ui-scoreboard-score').textContent();

/** A viewer's screen, at phone width, opened on the game and waiting for its live part. */
async function viewer({ dropMessages = false, blockLive = false, at = gamePage } = {}) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  if (blockLive) await context.route('**/api/v1/live**', (route) => route.abort());
  if (dropMessages) {
    // Lets the test throw live messages away before the page sees them.
    await context.addInitScript(() => {
      window.__dropLive = 0;
      window.__droppedLive = 0;
      const Native = window.EventSource;
      window.EventSource = class extends Native {
        addEventListener(type, listener, options) {
          if (type !== 'update') return super.addEventListener(type, listener, options);
          return super.addEventListener(
            type,
            (event) => {
              if (window.__dropLive > 0) {
                window.__dropLive -= 1;
                window.__droppedLive += 1;
                return;
              }
              listener(event);
            },
            options,
          );
        }
      };
    });
  }
  const page = await context.newPage();
  const snapshots = [];
  page.on('request', (request) => {
    if (request.url().includes(`${api}/snapshot`)) snapshots.push(Date.now());
  });
  await page.goto(origin + at);
  await page.locator('main').first().waitFor();
  return { context, page, snapshots };
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

  await step('a play appears on a second screen within 2 seconds', async () => {
    const first = await viewer();
    const second = await viewer();
    try {
      for (const screen of [first, second]) {
        await screen.page.locator('[data-live-connection="open"]').waitFor({ timeout: 10_000 });
      }
      note('the page arrives drawn with the game', (await sequenceOf(first.page)) >= 3);
      // Let the catch-up snapshot of opening settle before timing a play.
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
      note('the score moved', (await homeScore(second.page))?.trim() === '3');
      // One channel carries the latest play to everyone, so while the Bears hide their
      // players it names nobody (record 039).
      note(
        'the latest play is worded, naming nobody',
        (await second.page.getByText('Latest play: Hawks scored 3', { exact: true }).count()) > 0,
      );
      const clock = () => second.page.locator('.ui-scoreboard-period').textContent();
      const earlier = await clock();
      await pause(1_600);
      const later = await clock();
      note('the clock counts down on the device', earlier !== later, `${earlier} then ${later}`);
      const problems = await accessibilityProblems(second.page);
      note('accessibility: the live game', problems.length === 0, problems.join('; '));
      const [width, inner] = await second.page.evaluate(() => [
        document.documentElement.scrollWidth,
        window.innerWidth,
      ]);
      note('no sideways scrolling at phone width', width <= inner, `${width} > ${inner}`);
    } finally {
      await first.context.close();
      await second.context.close();
    }
  });

  // Step 2.225 (T-462, T-463): the snapshot knows each player by a key of this game only,
  // and a page holding an answer with other keys, as one opened before the release does,
  // takes the next answer whole and keeps following, a player's line included.
  await step(
    'the page follows with the new keys, and takes an answer with other keys whole',
    async () => {
      const answer = await (await fetch(origin + api + '/snapshot')).json();
      const keys = answer.players.map((p) => p.playerId);
      const v8 = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
      note(
        "the snapshot lists the Hawks' players (the Bears show theirs to staff)",
        keys.length >= 5,
        String(keys.length),
      );
      note(
        'each player is known by a version 8 key',
        keys.every((k) => v8.test(k)),
        keys.join(' '),
      );
      note(
        "no key is a person's id",
        keys.every((k) => ![...hawks, ...bears].includes(k)),
        keys.join(' '),
      );
      const screen = await viewer();
      try {
        const { page } = screen;
        await page.locator('[data-live-connection="open"]').waitFor({ timeout: 10_000 });
        await showsSequence(page, keeper.sequence(), 5_000);
        const hawksRows = page
          .locator('section[aria-labelledby="game-players"] table.ui-box-score')
          .filter({ has: page.locator('caption', { hasText: 'Hawks' }) })
          .locator('tbody tr');
        const drawn = await hawksRows.allTextContents();
        // The next snapshot the page asks for comes with other keys for every player.
        let changed = 0;
        await page.route(`**${api}/snapshot**`, async (route) => {
          const real = await route.fetch();
          const body = await real.json();
          for (const player of body.players ?? []) player.playerId = randomUUID();
          changed += 1;
          await route.fulfill({ response: real, json: body });
          await page.unroute(`**${api}/snapshot**`);
        });
        const asked = screen.snapshots.length;
        let sequence = await keeper.tap({ type: 'foul', side: 'home', playerId: hawks[1] });
        await showsSequence(page, sequence, 10_000);
        // Since step 2.104 (T-754) each live message carries the players, so the page asks
        // for no snapshot after a play: the next one is the one a quiet live game is checked
        // with every 30 seconds (T-255); 40 s at most.
        for (let tries = 0; tries < 200 && changed === 0; tries += 1) await pause(200);
        note(
          'a snapshot with other keys was taken',
          changed === 1 && screen.snapshots.length > asked,
          `${changed}`,
        );
        const before = await homeScore(page);
        const lineBefore = await hawksRows.allTextContents();
        note(
          'the page took the other keys whole: no line twice',
          lineBefore.length === drawn.length,
          `${lineBefore.length} of ${drawn.length}`,
        );
        sequence = await keeper.tap({ type: 'score', side: 'home', playerId: hawks[0], points: 2 });
        await showsSequence(page, sequence, 5_000);
        const after = await homeScore(page);
        note(
          'the score moved without a reload',
          Number(after) === Number(before) + 2,
          `${before} then ${after}`,
        );
        await page.waitForFunction(
          (rows) => {
            const now = [
              ...document.querySelectorAll(
                'section[aria-labelledby="game-players"] table.ui-box-score',
              ),
            ]
              .filter((t) => (t.querySelector('caption')?.textContent ?? '').includes('Hawks'))
              .flatMap((t) =>
                [...t.querySelectorAll('tbody tr')].map((r) =>
                  (r.textContent ?? '').replace(/\d+:\d\d/g, ''),
                ),
              );
            return now.length === rows.length && now.some((row, i) => row !== rows[i]);
          },
          lineBefore.map(withoutTime),
          { timeout: 5_000 },
        );
        const lineAfter = await hawksRows.allTextContents();
        // Every player on the floor gains time with the clock (step 2.197): the line that
        // changed is the one whose numbers changed, read without its minutes.
        const moved = lineAfter.filter((row, i) => withoutTime(row) !== withoutTime(lineBefore[i]));
        note(
          "one player's line changed without a reload, and no line twice",
          moved.length === 1 && lineAfter.length === drawn.length,
          moved.join(' | '),
        );
      } finally {
        await screen.context.close();
      }
    },
  );

  await step('messages dropped on purpose: the page recovers by snapshot', async () => {
    const screen = await viewer({ dropMessages: true });
    try {
      await screen.page.locator('[data-live-connection="open"]').waitFor({ timeout: 10_000 });
      await showsSequence(screen.page, keeper.sequence(), 5_000);
      const shown = await sequenceOf(screen.page);
      await screen.page.evaluate(() => (window.__dropLive = 2));
      await keeper.tap({ type: 'score', side: 'away', playerId: bears[0], points: 2 });
      await keeper.tap({ type: 'foul', side: 'away', playerId: bears[1] });
      await screen.page.waitForFunction(() => window.__droppedLive === 2, null, {
        timeout: 5_000,
      });
      note('two messages were dropped', true);
      note('the page did not guess past them', (await sequenceOf(screen.page)) === shown);
      const asked = screen.snapshots.length;
      const sequence = await keeper.tap({
        type: 'score',
        side: 'home',
        playerId: hawks[1],
        points: 2,
      });
      await showsSequence(screen.page, sequence, 5_000);
      note('the gap was answered by a snapshot', screen.snapshots.length > asked);
      note('the page shows the game as it stands', (await homeScore(screen.page))?.trim() === '7'); // 3, 2 (step 2.225), 2
      note(
        "the Bears' points from the dropped messages are there",
        (await screen.page.locator('.ui-scoreboard-side').first().textContent())?.includes('2'),
      );
      const html = await screen.page.content();
      note(
        "no staff-only player's name reaches a viewer",
        bearsNames.every((name) => !html.includes(name)),
        bearsNames
          .filter((name) => html.includes(name))
          .map((name) => {
            const at = html.indexOf(name);
            return `${name}: …${html.slice(Math.max(0, at - 80), at + 40)}…`;
          })
          .join(' | '),
      );
    } finally {
      await screen.context.close();
    }
  });

  await step('a blocked live connection falls back to polling every 5 seconds', async () => {
    const screen = await viewer({ blockLive: true });
    try {
      await screen.page
        .locator('[data-live-connection="unavailable"]')
        .waitFor({ timeout: 10_000 });
      note('the page knows the live connection cannot be made', true);
      const sequence = await keeper.tap({ type: 'timeout', side: 'home', seconds: 60 });
      await showsSequence(screen.page, sequence, 8_000);
      note(
        'a play still appears, by snapshot',
        (await connectionOf(screen.page)) === 'unavailable',
      );
      await pause(5_500);
      const times = screen.snapshots;
      const gaps = times.slice(1).map((t, i) => t - (times[i] ?? t));
      note(
        'the snapshot is fetched again every 5 seconds',
        times.length >= 2 && gaps.every((g) => g >= 4_000 && g <= 7_000),
        `${times.length} fetches, gaps ${gaps.join(', ')} ms`,
      );
    } finally {
      await screen.context.close();
    }
  });

  await step('a game card on the home and schedule pages opens its game', async () => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
    try {
      const page = await context.newPage();
      for (const from of ['/north-valley', '/north-valley/schedule']) {
        await page.goto(origin + from);
        // The first card a visitor can see: a past round's cards may be folded away.
        const card = page.locator('main a[href*="/games/"]:visible').first();
        const shows = (await card.textContent()) ?? '';
        const [answer] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().isNavigationRequest() && r.url().includes('/games/'),
          ),
          card.click(),
        ]);
        await page.waitForURL(/\/games\//);
        note(
          `a card on ${from} opens a game page`,
          answer?.status() === 200,
          `${answer?.status()}`,
        );
        const title = (await page.locator('h1').first().textContent()) ?? '';
        const [away = '', home = ''] = title.split(' at ');
        note(
          `the game page opened from ${from} is the card's game`,
          away !== '' && home !== '' && shows.includes(away) && shows.includes(home),
          `"${title}" from a card saying "${shows}"`,
        );
      }
    } finally {
      await context.close();
    }
  });

  await step(
    'every card leads to its game: a live one to its board, a coming one to its panel',
    async () => {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      try {
        const page = await context.newPage();
        /** Taps the first card of a state on the home page; says what its link said. */
        const tap = async (status) => {
          await page.goto(`${origin}/north-valley`);
          const link = page
            .locator(`main article.ui-game-card[data-status="${status}"] a.ui-game-link`)
            .first();
          const said = ((await link.textContent()) ?? '').trim();
          await Promise.all([page.waitForURL(/\/games\//), link.click()]);
          await page.locator('main .ui-scoreboard').waitFor();
          return said;
        };
        // The league's own live game, the one scored above (Bears at Hawks), under "Live now"
        // on the home page: one made-up world (step 2.152).
        const live = await tap('live');
        note(
          "the live card's link says what the game is and how it stands",
          /^Bears against Hawks, live, \d+ to \d+$/.test(live),
          live,
        );
        note(
          "a tap on the live game's card lands on its page",
          ((await page.locator('h1').first().textContent()) ?? '') === 'Bears at Hawks',
        );
        note(
          'the page it lands on shows the live board',
          (await page.locator('.ui-scoreboard[data-state="live"] .ui-live').count()) === 1 &&
            (await page.locator('[data-live-status="live"]').count()) === 1 &&
            (await page.locator('.ui-scoreboard-score').count()) === 2,
        );
        // A game still to play, under "The next matchups".
        const coming = await tap('scheduled');
        note(
          "a coming game's link says who plays and when",
          / against .+, .+\d/.test(coming),
          coming,
        );
        const [away = '', home = ''] = (
          (await page.locator('h1').first().textContent()) ?? ''
        ).split(' at ');
        note(
          "a tap on a coming game's card lands on that game's page",
          away !== '' && home !== '' && coming.startsWith(`${away} against ${home}`),
          `${away} at ${home} from "${coming}"`,
        );
        note(
          'the page it lands on shows the panel of a game still to play',
          (await page.locator('.ui-scoreboard[data-state="other"]').count()) === 1 &&
            (await page.locator('.ui-scoreboard-score').count()) === 0 &&
            (await page.locator('.ui-scoreboard-when').count()) === 1 &&
            (await page.getByText('This game has not started yet.').count()) === 1,
        );
        // And one that is off: its card leads to a page that says so.
        const off = await tap('postponed');
        note("a postponed game's link says so", off.endsWith(', postponed'), off);
        note(
          'the page it lands on says the game has been postponed',
          (await page.getByText('This game has been postponed.').count()) === 1 &&
            (await page.locator('.ui-scoreboard .ui-game-state').textContent()) === 'Postponed',
        );
        const problems = await accessibilityProblems(page);
        note('accessibility: a postponed game', problems.length === 0, problems.join('; '));
      } finally {
        await context.close();
      }
    },
  );

  await step(
    'a page opened before tip-off is drawn again when the game starts and ends',
    async () => {
      const screen = await viewer({ at: `/north-valley/games/${laterGameId}` });
      const { page } = screen;
      const playsHeading = () => page.getByRole('heading', { name: 'Play by play' }).count();
      try {
        note(
          'before tip-off the page says the game has not started',
          (await page.getByText('This game has not started yet.').count()) > 0,
        );
        note('before tip-off there is no play-by-play', (await playsHeading()) === 0);
        await page.locator('[data-live-connection="open"]').waitFor({ timeout: 10_000 });
        const owner = scorekeeper({ game: laterGameId, token: 'local-owner-token' });
        await owner.open();
        await owner.tap(
          { type: 'lineup', side: 'home', playerIds: hawks },
          { type: 'lineup', side: 'away', playerIds: lions },
          { type: 'start' },
          { type: 'score', side: 'home', playerId: hawks[0], points: 2 },
        );
        await page.getByRole('link', { name: 'Show newer plays' }).waitFor({ timeout: 10_000 });
        note('once it starts the page shows its play-by-play', (await playsHeading()) === 1);
        const period = (await page.locator('.ui-scoreboard-period').textContent()) ?? '';
        note('a halves game says Half 1 from tip-off', period.startsWith('Half 1'), period);
        await page.locator('[data-live-connection="open"]').waitFor({ timeout: 10_000 });
        await owner.tap({ type: 'end' });
        await page.getByRole('heading', { name: 'Box scores' }).waitFor({ timeout: 10_000 });
        note('once it ends the page shows the box scores', true);
        // The box score tables themselves, under their own heading, one a team: the
        // play-by-play is drawn as tables too, so counting every table proved nothing.
        const boxScores = page.locator(
          'section[aria-labelledby="game-box-scores"] table.ui-box-score',
        );
        note(
          'both teams have a box score',
          (await boxScores.count()) === 2 &&
            (await page.locator('table.ui-box-score').count()) === 2,
          `${await boxScores.count()} box score tables of ${await page.locator('table').count()} tables`,
        );
        const named = await boxScores.locator('caption').allTextContents();
        note(
          'the two box scores are the two teams of the game, away team first',
          named.join() === 'Lions,Hawks',
          named.join(),
        );
        note(
          'a finished game has no link to newer plays',
          (await page.getByRole('link', { name: 'Show newer plays' }).count()) === 0,
        );
        const problems = await accessibilityProblems(page);
        note('accessibility: a game ended while open', problems.length === 0, problems.join('; '));
      } finally {
        await screen.context.close();
      }
    },
  );

  await step('a finished game is drawn and not followed', async () => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      let listened = false;
      page.on('request', (r) => {
        if (r.url().includes('/api/v1/live')) listened = true;
      });
      await page.goto(`${origin}/north-valley/games/01900000-0000-7000-8000-006a00000005`);
      await page.locator('main').first().waitFor();
      note(
        'the finished game shows its result',
        (await page.getByText('Only the final score was recorded for this game.').count()) > 0,
      );
      await pause(1_000);
      note('a finished game opens no live connection', !listened);
      const problems = await accessibilityProblems(page);
      note('accessibility: a finished game', problems.length === 0, problems.join('; '));
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Live game browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Live game browser check passed: ${checked.length} checks in a real browser.`);
