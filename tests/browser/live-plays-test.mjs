// Step 2.104: a live game's play-by-play, bonus, timeouts and player lines follow the game
// on the page, in a real browser against the web app on its made-up stand-in (APP_ENV=test).
// Nothing leaves this computer; every team and player is made up. Builds the app first
// unless given --no-build.
//
// The made-up scorekeeper scores Hawks v Bears through the tracker's own endpoints while
// two viewers watch /north-valley/games/{game} (P7 §5.3, T6 §6, T-753 to T-755):
// - a play, an Undo and a correction (a foul taken back, its own row) each show in the second
//   screen's play-by-play within 2 seconds, with no reading of the page again;
// - the live lines mark the five players on the floor;
// - a timeout changes the timeouts left on the second screen;
// - the Bears show their players to their staff only: none of their names reaches a viewer;
// - the connection is cut: "Reconnecting. The score will catch up." shows within 10
//   seconds; restored, the line goes and the score is the one the scorekeeper made meanwhile.
// - snapshots refused while the connection stays open: the same line within 40 seconds,
//   gone once a snapshot comes (T-756);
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
const bearsNames = ['Sol', 'Tam', 'Uma', 'Vic', 'Wes', 'Xan', 'Bearsley'];
const gamePage = `/north-valley/games/${gameId}`;
// The youth league's first winter game, box-scored and final (stand-in-world-seed.ts).
const youthFinal = '01900000-0000-7000-8000-0000b2001388';
const api = `/api/v1/leagues/${leagueId}/games/${gameId}`;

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
      const reply = await post('/session', { type: 'open', deviceId: 'live-plays-tablet' });
      sessionId = reply.sessionId;
      if (typeof sessionId !== 'string') throw new Error(`no session: ${JSON.stringify(reply)}`);
    },
    /** One tap; resolves with its command ID (the play's ID) and the sequence after it. */
    tap: async (input, protocolVersion = 1) => {
      const commandId = randomUUID();
      const reply = await post('/commands', {
        protocolVersion,
        sessionId,
        commands: [{ commandId, at: Date.now(), input }],
      });
      const refused = reply.results.filter((r) => r.status !== 'accepted');
      if (refused.length > 0) throw new Error(`refused: ${JSON.stringify(refused)}`);
      sequence = reply.sequence;
      return { commandId, sequence };
    },
    sequence: () => sequence,
  };
}

const showsSequence = (page, sequence, timeout) =>
  page.waitForFunction(
    (n) => Number(document.querySelector('[data-live-sequence]')?.dataset.liveSequence) >= n,
    sequence,
    { timeout },
  );
const homeScore = (page) =>
  page.locator('.ui-scoreboard-side').last().locator('.ui-scoreboard-score').textContent();
const playRows = (page) =>
  page.locator('section[aria-labelledby="game-plays"] tbody tr').allTextContents();
/** Waits, at most `ms`, until the play-by-play's rows pass `test`; returns how long it took. */
async function playsBecome(page, test, ms) {
  const before = Date.now();
  while (Date.now() - before <= ms) {
    if (test(await playRows(page))) return Date.now() - before;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return Number.POSITIVE_INFINITY;
}

async function viewer() {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  // Lets the test drop the page's live connection as a lost signal does: the stream ends
  // with an error and the page's own retries are what bring it back.
  await context.addInitScript(() => {
    const Native = window.EventSource;
    const sources = [];
    window.EventSource = class extends Native {
      constructor(...args) {
        super(...args);
        sources.push(this);
      }
      get readyState() {
        return this.dropped === true ? 2 : super.readyState;
      }
    };
    window.__dropLive = () => {
      for (const source of sources.splice(0)) {
        source.dropped = true;
        Native.prototype.close.call(source);
        source.dispatchEvent(new Event('error'));
      }
    };
  });
  const page = await context.newPage();
  let reads = 0;
  page.on('request', (request) => {
    if (request.isNavigationRequest()) reads += 1;
  });
  await page.goto(origin + gamePage);
  await page.locator('[data-live-connection="open"]').waitFor({ timeout: 10_000 });
  return { context, page, reads: () => reads };
}

if (browser) {
  const keeper = scorekeeper();
  await step('the scorekeeper opens the game and tips off', async () => {
    await keeper.open();
    await keeper.tap({ type: 'lineup', side: 'home', playerIds: hawks });
    await keeper.tap({ type: 'lineup', side: 'away', playerIds: bears });
    await keeper.tap({ type: 'start' });
  });

  let first;
  let second;
  await step('two screens open the game', async () => {
    first = await viewer();
    second = await viewer();
    await showsSequence(second.page, keeper.sequence(), 5_000);
  });

  if (second) {
    await step('a play shows in the play-by-play of a second screen within 2 seconds', async () => {
      const rows = (await playRows(second.page)).length;
      await keeper.tap({ type: 'score', side: 'home', playerId: hawks[0], points: 3 });
      const took = await playsBecome(
        second.page,
        (now) => now.length === rows + 1 && /Hawks scored 3/.test(now[0] ?? ''),
        2_000,
      );
      note('the play is added on top within 2 seconds', took <= 2_000, `${took} ms`);
      note('its row says the score after it', /0–3/.test((await playRows(second.page))[0] ?? ''));
    });

    await step('an Undo takes the play away within 2 seconds', async () => {
      await keeper.tap({ type: 'score', side: 'home', playerId: hawks[1], points: 2 });
      await playsBecome(second.page, (now) => /Hawks scored 2/.test(now[0] ?? ''), 2_000);
      const rows = (await playRows(second.page)).length;
      await keeper.tap({ type: 'undo' });
      const took = await playsBecome(
        second.page,
        (now) => now.length === rows - 1 && /Hawks scored 3/.test(now[0] ?? ''),
        2_000,
      );
      note('the undone play is gone within 2 seconds', took <= 2_000, `${took} ms`);
    });

    await step('a correction shows within 2 seconds', async () => {
      // At the table a play is corrected by taking it back: a foul given in error.
      const fouls = () => second.page.getByText(/^Team fouls/).textContent();
      const before = await fouls();
      await keeper.tap({ type: 'foul', side: 'away', playerId: bears[0] });
      await second.page.waitForFunction(
        (was) =>
          [...document.querySelectorAll('p')].find((p) => p.textContent?.startsWith('Team fouls'))
            ?.textContent !== was,
        before,
        { timeout: 2_000 },
      );
      const rows = (await playRows(second.page)).length;
      const at = Date.now();
      await keeper.tap({ type: 'unfoul', side: 'away', playerId: bears[0] });
      await second.page.waitForFunction(
        (was) =>
          [...document.querySelectorAll('p')].find((p) => p.textContent?.startsWith('Team fouls'))
            ?.textContent === was,
        before,
        { timeout: 2_000 },
      );
      note('the foul taken back shows within 2 seconds', Date.now() - at <= 2_000);
      // A take-back has a row of its own (T-763), added on top as any play.
      const took = await playsBecome(
        second.page,
        (now) => now.length === rows + 1 && /Foul taken back \(Bears\)/.test(now[0] ?? ''),
        2_000,
      );
      note('the take-back is its own row on top', took <= 2_000, (await playRows(second.page))[0]);
      const text = await second.page.locator('main').textContent();
      const named = bearsNames.filter((name) => text?.includes(name));
      note("no staff-only team's player is named", named.length === 0, named.join(', '));
    });

    await step('the live lines mark who is on the floor', async () => {
      const marks = second.page.locator('section[aria-labelledby="game-players"] .ui-mark');
      note('the five Hawks on the floor are marked', (await marks.count()) === 5);
      const words = await marks.first().locator('.ui-visually-hidden').textContent();
      note('the mark says it in words', words === 'On the floor', String(words));
      note('its words on hover', (await marks.first().getAttribute('title')) === 'On the floor');
    });

    await step('a timeout changes the timeouts left on the second screen', async () => {
      const said = () => second.page.locator('.game-timeouts').textContent();
      const before = await said();
      await keeper.tap({ type: 'timeout', side: 'home', seconds: 60 });
      const at = Date.now();
      await second.page.waitForFunction(
        (was) => document.querySelector('.game-timeouts')?.textContent !== was,
        before,
        { timeout: 2_000 },
      );
      note('the timeouts left changed within 2 seconds', Date.now() - at <= 2_000);
      note('the page was not read again', second.reads() === 1, `${second.reads()} readings`);
      const problems = await accessibilityProblems(second.page);
      note('accessibility: the live play-by-play', problems.length === 0, problems.join('; '));
    });

    await step('a lost connection says so, and the score catches up', async () => {
      const line = second.page.locator('[data-reconnecting]');
      note('no reconnecting line while connected', (await line.count()) === 0);
      await second.context.setOffline(true);
      await second.context.route('**/api/v1/live**', (route) => route.abort());
      await second.page.evaluate(() => window.__dropLive());
      const cut = Date.now();
      await line.waitFor({ timeout: 10_000 });
      note('the line shows within 10 seconds', Date.now() - cut <= 10_000);
      note(
        'its words',
        (await line.textContent())?.trim() === 'Reconnecting. The score will catch up.',
      );
      const { sequence } = await keeper.tap({
        type: 'score',
        side: 'home',
        playerId: hawks[2],
        points: 2,
      });
      await second.context.unroute('**/api/v1/live**');
      await second.context.setOffline(false);
      await line.waitFor({ state: 'detached', timeout: 10_000 });
      await showsSequence(second.page, sequence, 10_000);
      note('the score is current', (await homeScore(second.page))?.trim() === '5');
      note('the first screen saw it too', (await homeScore(first.page))?.trim() === '5');
    });

    // A connection can say it is open and bring nothing (a server stopped politely, a
    // phone's half-open connection): the page's snapshots are then what tell it (T-756).
    await step('snapshots refused while the connection stays open says so too', async () => {
      const line = second.page.locator('[data-reconnecting]');
      // After the cut above the page opens its connection again on its slower refusal delays.
      await second.page.locator('[data-live-connection="open"]').waitFor({ timeout: 60_000 });
      const snapshots = `**/games/${gameId}/snapshot**`;
      let refused = 0;
      await second.context.route(snapshots, (route) => {
        refused += 1;
        return route.abort();
      });
      const cut = Date.now();
      // The quiet game's snapshot comes every 30 seconds, the line 2 seconds after one fails.
      await line.waitFor({ timeout: 40_000 });
      note(
        'the line shows within 40 seconds',
        Date.now() - cut <= 40_000,
        `${Date.now() - cut} ms`,
      );
      note('a snapshot was refused', refused > 0);
      note(
        'the connection still says it is open',
        (await second.page.locator('[data-live-connection="open"]').count()) === 1,
      );
      await second.context.unroute(snapshots);
      const back = Date.now();
      await line.waitFor({ state: 'detached', timeout: 10_000 });
      note('the line goes once a snapshot comes', Date.now() - back <= 10_000);
    });

    // Step 2.197: the game ended, its page at 390 wide shows each player's minutes first in
    // the box score (this season names no statistics, so its standard set with minutes is
    // shown), and Ray, the Hawks' sixth who never came on, reads "Did not play", drawn, not
    // hidden by the column edge (table-edge.tsx). A season that names its statistics without
    // minutes (the youth league's winter, its box-scored final) shows no MIN at all.
    await step('the final box score shows minutes and "Did not play" at 390 wide', async () => {
      // A free throw and five fouls for one Hawk (the foul limit, so his name has the dot
      // and both tables keep its room): the Hawks' table is then wider than a phone and its
      // box scrolls, which is when the note cell was hidden (the 390 picture of part 2).
      await keeper.tap({ type: 'score', side: 'home', playerId: hawks[1], points: 1 });
      for (let foul = 0; foul < 5; foul += 1) {
        await keeper.tap({ type: 'foul', side: 'home', playerId: hawks[1] });
      }
      await keeper.tap({ type: 'end' });
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await page.goto(origin + gamePage);
      const hawksTable = page.locator('table.ui-box-score', {
        has: page.locator('caption', { hasText: 'Hawks' }),
      });
      await hawksTable.waitFor({ timeout: 10_000 });
      const heads = await hawksTable.locator('thead th').allInnerTexts();
      note(
        "the Hawks' box score has MIN first after the name",
        /^MIN\b/.test(heads[2] ?? ''),
        heads.join('|'),
      );
      const minutes = await hawksTable
        .locator('tbody tr', { hasText: 'Max' })
        .locator('td.ui-num')
        .nth(1)
        .innerText();
      note(
        "a starter's minutes read as minutes and seconds",
        /^\d+:\d\d$/.test(minutes.trim()),
        minutes,
      );
      const didNotPlay = hawksTable
        .locator('tbody tr', { hasText: 'Ray' })
        .locator('td.ui-box-note');
      const wrap = page.locator('.ui-table-wrap', { has: hawksTable });
      // "Did not play" is drawn at 390 whether or not the table scrolls there (it is within a
      // pixel of the box on some fonts), and at 320, where the name column takes more than
      // half the box and the table surely scrolls: the case the column edge once hid it in.
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.waitForTimeout(500);
        const scroll = await wrap.evaluate((box) => ({
          wide: box.scrollWidth,
          seen: box.clientWidth,
          marks: box.querySelectorAll('.ui-mark').length,
        }));
        note(
          `the foul-limit dot is drawn at ${width} wide${width === 320 ? " and the Hawks' box score scrolls" : ''}`,
          scroll.marks === 1 && (width !== 320 || scroll.wide > scroll.seen + 20),
          JSON.stringify(scroll),
        );
        const shown = await didNotPlay.evaluate((cell) => ({
          text: cell.textContent,
          cut: cell.hasAttribute('data-cut'),
          opacity: getComputedStyle(cell).opacity,
          width: cell.getBoundingClientRect().width,
        }));
        note(
          `the sixth Hawk's "Did not play" is drawn at ${width} wide`,
          shown.text === 'Did not play' && !shown.cut && shown.opacity === '1' && shown.width > 0,
          JSON.stringify(shown),
        );
      }
      await page.goto(`${origin}/harbor-city/games/${youthFinal}`);
      const boxes = page.locator('table.ui-box-score');
      await boxes.first().waitFor({ timeout: 10_000 });
      const youthHeads = await boxes.locator('thead th').allInnerTexts();
      note(
        'a season naming its statistics without minutes shows no MIN',
        youthHeads.some((h) => /^PTS\b/.test(h)) && !youthHeads.some((h) => /^MIN\b/.test(h)),
        youthHeads.join('|'),
      );
      await context.close();
    });
  }
  await first?.context.close();
  await second?.context.close();
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Live plays browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Live plays browser check passed: ${checked.length} checks in a real browser.`);
