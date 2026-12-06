// Step 2.343: the same scorer's second tab. In a real browser against the web app on its
// made-up stand-in (APP_ENV=test): nothing leaves this computer; every team, game and
// person is made up. Builds the app first unless given --no-build.
//
// One device (one browser context), one scorekeeper, two tabs of one game:
// - the first tab scores; the second, opened on the same game, says in plain words that
//   the game is open in another tab, shows no scoring screen and records nothing, while
//   the first tab keeps scoring;
// - the first tab closed, the second opens the game by itself (no reload) and scores, and
//   every play is on the server once;
// - a third tab presses "Score here instead" while the second holds a play waiting to
//   send: the third scores, the second says the game is now scored in another tab or
//   window and records nothing, and both plays reach the server once each (S-394).
import {
  addPlayers,
  court,
  leagueId,
  liveGame,
  owner,
  scorekeeper,
  sizes,
  starters,
  trackerPath,
} from './tracker-driver.mjs';
import {
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';

const [phone] = sizes;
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

// The words of packages/site/src/messages/en/tracker-states.ts, written here by hand.
const otherTabWords =
  'This game is already open for scoring in another tab or window on this device. This tab records nothing. Keep scoring there, close it and this tab carries on by itself, or tap Score here instead.';
const tookWords =
  'This game is now being scored in another tab or window on this device. This tab records nothing more. Plays it had waiting to send are sent from there.';

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

/** How many of the server's plays are points: the box score is made from them. */
const serverPoints = async (origin) => {
  const answer = await fetch(`${origin}/api/v1/leagues/${leagueId}/games/${liveGame}/state`, {
    headers: { cookie: `${owner.name}=${owner.value}`, origin },
  });
  const text = await answer.text();
  if (!answer.ok) throw new Error(`/state answered ${answer.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text).state.plays.filter((p) => typeof p.points === 'number').length;
};

async function tabOf(context, origin) {
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}${trackerPath()}`);
  const c = court(page);
  const play = async (side, jersey, act) => {
    const options = c.pad.locator(
      `[data-options="${await c.tile(side, jersey).getAttribute('data-player')}"]`,
    );
    if (!(await options.isVisible())) await c.tile(side, jersey).tap();
    await c.recorded(() => options.locator(`[data-act="${act}"]`).tap());
    await c.pad.locator('[data-rest]').waitFor();
  };
  return { page, c, play, errors };
}

async function run(browser) {
  const origin = `http://localhost:${await freePort()}`;
  const server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
  });
  const context = await browser.newContext({
    viewport: { width: phone.width, height: phone.height },
    hasTouch: true,
  });
  try {
    await waitFor(`${origin}/`, server);
    await addPlayers(origin);
    await context.addCookies([{ ...scorekeeper, url: origin }]);
    const first = await tabOf(context, origin);
    await first.c.open();
    for (const jersey of starters) await first.c.tile('home', jersey).tap();
    for (const jersey of starters) await first.c.tile('away', jersey).tap();
    await first.page.locator('[data-scoring][data-stage="play"]').waitFor();
    if (await first.c.startButton.isVisible()) await first.c.startButton.tap();
    await first.play('home', 5, 'p2');
    await first.c.saved();

    const second = await tabOf(context, origin);
    await step('the second tab says the game is open in another tab', async () => {
      const notice = second.page.locator('[data-other-tab]');
      await notice.waitFor();
      note(
        'the second tab says so in plain words',
        (await notice.locator('.court-notice').innerText()).trim() === otherTabWords,
        await notice.innerText(),
      );
      // Long enough for an opening to have shown the screen, had the guard let it.
      await second.page.waitForTimeout(3_000);
      note(
        'the second tab shows no scoring screen; its one button is "Score here instead"',
        (await second.page.locator('[data-scoring]').count()) === 0 &&
          (await second.page.locator('[data-tracker] button').count()) === 1 &&
          (await second.page.locator('[data-score-here]').innerText()).trim() ===
            'Score here instead' &&
          (await notice.isVisible()),
        String(await second.page.locator('[data-tracker] button').count()),
      );
      const wide = await second.page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      note('at 390 wide the notice is not cut', phone.width !== 390 || wide <= 0, String(wide));
    });

    await step('the first tab keeps scoring', async () => {
      await first.play('home', 7, 'p2');
      await first.c.saved();
      note(
        'the first tab still scores: both its plays are on the server, nothing from the second',
        (await serverPoints(origin)) === 2,
        String(await serverPoints(origin)),
      );
    });

    await step('the first tab closed, the second scores without a reload', async () => {
      const loads = [];
      second.page.on('load', () => loads.push(Date.now()));
      await first.page.close({ runBeforeUnload: true });
      const { tookOver } = await second.c.open();
      note(
        'the second tab opens the game by itself, with no reload and no takeover question',
        loads.length === 0 && !tookOver,
        JSON.stringify({ loads: loads.length, tookOver }),
      );
      await second.page.locator('[data-scoring][data-stage="play"]').waitFor();
      await second.play('home', 9, 'p2');
      await second.c.saved();
      note(
        'its play is on the server once, after the first tab’s two',
        (await serverPoints(origin)) === 3,
        String(await serverPoints(origin)),
      );
    });
    const third = await tabOf(context, origin);
    await step('a third tab scores here instead, and the second stops', async () => {
      await third.page.locator('[data-other-tab]').waitFor();
      // The second tab's next play cannot reach the server: it waits on the device.
      await second.page.route('**/commands', (route) => route.abort());
      await second.play('home', 11, 'p2');
      await third.page.locator('[data-score-here]').tap();
      const { tookOver } = await third.c.open();
      const lost = second.page.locator('[data-lost-tab]');
      await lost.waitFor();
      note(
        'the tab scored here instead from says so in plain words, and shows no scoring screen',
        (await lost.innerText()).trim() === tookWords &&
          (await second.page.locator('[data-scoring]').count()) === 0 &&
          (await second.page.locator('[data-tracker] button').count()) === 0,
        await lost.innerText(),
      );
      await third.page.locator('[data-scoring][data-stage="play"]').waitFor();
      await third.play('away', 3, 'p2');
      await third.c.saved();
      note(
        'the waiting play and the third tab’s play are each on the server once',
        (await serverPoints(origin)) === 5,
        JSON.stringify({ points: await serverPoints(origin), tookOver }),
      );
    });
    for (const [name, tab] of [
      ['first', first],
      ['second', second],
      ['third', third],
    ]) {
      note(`no script error in the ${name} tab`, tab.errors.length === 0, tab.errors.join(' | '));
    }
  } finally {
    await context.close();
    server.child.kill();
  }
}

const browser = built ? await launch() : null;
if (browser) await step('the run', () => run(browser));
await browser?.close();

for (const label of checked) console.log(`checked: ${label}`);
if (failures.length > 0) {
  console.error(`second-tab: ${failures.length} failed`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`second-tab: all ${checked.length} checks passed`);
