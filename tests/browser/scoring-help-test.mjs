// Step 2.266 (S-223): the scoring screen's how-to sits behind a "?" button, in a real
// browser against the web app on its made-up stand-in (APP_ENV=test). Nothing leaves
// this computer; every team, game and person is made up. Builds the app first unless
// given --no-build.
//
// At the phone upright (390 x 844), the same phone with its browser's bars (390 x 664)
// and a tablet upright, one game each, on a server of its own:
// - Under way, the help is not shown, and the "?" is a real button, 44 or more high,
//   named for a screen reader and saying aria-expanded false.
// - Tapped, the help opens (four sentences, aria-expanded true) and is whole on the
//   screen; tapped again, it closes.
// - Tapping a score button still records, as before; a tap on a player still opens
//   the player's buttons; nothing scrolls sideways.
// (With scripts off the scoring screen is not drawn at all; its unit test holds the
// help's own scripts-off fallback.)
import { addPlayers, court, scorekeeper, sizes, starters, trackerPath } from './tracker-driver.mjs';
import {
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';

process.setMaxListeners(32);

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
const [phone, , tabletUpright, , phoneInBrowser] = sizes;

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

const twoFrames = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** What the help is doing: its button and its sentences, as a person sees them. */
const helpNow = (page) =>
  page.evaluate(() => {
    const button = document.querySelector('[data-help-button]');
    const hint = document.querySelector('[data-hint]');
    const rest = document.querySelector('[data-pad] [data-rest]');
    const shown =
      hint === null
        ? []
        : [...hint.querySelectorAll('p')].filter((p) => p.getClientRects().length > 0);
    const edge = rest?.getBoundingClientRect();
    const b = button?.getBoundingClientRect();
    return {
      button: button !== null,
      tag: button?.tagName,
      expanded: button?.getAttribute('aria-expanded'),
      controls: button?.getAttribute('aria-controls'),
      controlsHint: button?.getAttribute('aria-controls') === hint?.id,
      name: button?.getAttribute('aria-label'),
      high: b === undefined ? 0 : Math.round(b.height),
      wide: b === undefined ? 0 : Math.round(b.width),
      buttonWhole:
        b !== undefined &&
        edge !== undefined &&
        b.top >= edge.top - 0.5 &&
        b.bottom <= edge.bottom + 0.5 &&
        b.right <= window.innerWidth,
      hintDrawn: hint !== null && hint.getClientRects().length > 0,
      sentences: shown.length,
      sentencesWhole: shown.every((p) => {
        const r = p.getBoundingClientRect();
        return (
          edge !== undefined && r.bottom <= edge.bottom + 0.5 && r.right <= window.innerWidth + 0.5
        );
      }),
      sideways: document.documentElement.scrollWidth - window.innerWidth,
    };
  });

async function oneGame(browser, size) {
  const at = `${size.width} x ${size.height}`;
  const origin = `http://localhost:${await freePort()}`;
  const server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
  });
  let context;
  try {
    await waitFor(`${origin}/`, server);
    await addPlayers(origin);
    context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      hasTouch: true,
    });
    await context.addCookies([{ ...scorekeeper, url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}${trackerPath()}`);
    const c = court(page);
    await c.open();
    for (const jersey of starters) await c.tile('home', jersey).tap();
    for (const jersey of starters) await c.tile('away', jersey).tap();
    await page.locator('[data-scoring][data-stage="play"]').waitFor();
    await c.pad.locator('[data-rest]').waitFor();

    await step(`${at}: the help is not shown until "?" is tapped`, async () => {
      await twoFrames(page);
      const seen = await helpNow(page);
      note(
        `${at}: at rest the "?" is a real button, 44 or more, named, closed, and no help is drawn`,
        seen.button &&
          seen.tag === 'BUTTON' &&
          seen.expanded === 'false' &&
          seen.controlsHint &&
          seen.name === 'How to score' &&
          seen.high >= 44 &&
          seen.wide >= 44 &&
          seen.buttonWhole &&
          !seen.hintDrawn &&
          seen.sentences === 0,
        JSON.stringify(seen),
      );
      const text = await page.locator('[data-pad]').innerText();
      note(`${at}: no how-to sentence is on the screen`, !/Tap a player, then/.test(text), text);
    });

    await step(`${at}: tapped, it opens, whole; tapped again, it closes`, async () => {
      const button = page.locator('[data-help-button]');
      await button.tap();
      await twoFrames(page);
      const open = await helpNow(page);
      note(
        `${at}: opened: aria-expanded true, the sentences drawn and whole, nothing sideways`,
        open.expanded === 'true' &&
          open.hintDrawn &&
          open.sentences >= 2 &&
          open.sentencesWhole &&
          open.buttonWhole &&
          open.sideways <= 0,
        JSON.stringify(open),
      );
      const text = await page.locator('[data-hint]').innerText();
      note(`${at}: the opened help says how to score`, /Tap a player, then/.test(text), text);
      await button.press('Enter');
      await twoFrames(page);
      const closedByKey = await helpNow(page);
      note(
        `${at}: the Enter key closes it`,
        closedByKey.expanded === 'false' && !closedByKey.hintDrawn,
        JSON.stringify(closedByKey),
      );
      await button.press('Space');
      await twoFrames(page);
      note(`${at}: the Space key opens it`, (await helpNow(page)).expanded === 'true');
      await button.tap();
      await twoFrames(page);
      const closed = await helpNow(page);
      note(
        `${at}: closed again by a tap`,
        closed.expanded === 'false' && !closed.hintDrawn && closed.sentences === 0,
        JSON.stringify(closed),
      );
    });

    await step(`${at}: scoring is as before`, async () => {
      const id = await c.tile('home', 5).getAttribute('data-player');
      await c.tile('home', 5).tap();
      const options = c.pad.locator(`[data-options="${id}"]`);
      await options.waitFor();
      await c.recorded(() => options.locator('[data-act="p2"]').tap());
      await c.pad.locator('[data-rest]').waitFor();
      note(
        `${at}: a basket still records`,
        JSON.stringify(await c.score()) === '{"home":2,"away":0}',
        JSON.stringify(await c.score()),
      );
      note(`${at}: and the help is still closed after it`, !(await helpNow(page)).hintDrawn);
    });

    note(`${at}: no script errors`, errors.length === 0, errors.join(' | '));
    await page.close();
  } finally {
    await context?.close();
    server.child.kill();
  }
}

const browser = built ? await launch() : null;
if (browser) {
  for (const size of [phone, phoneInBrowser, tabletUpright]) {
    await step(`${size.width} x ${size.height}: one game`, () => oneGame(browser, size));
  }
}
await browser?.close();

if (failures.length > 0) {
  console.error(`Scoring help browser test: ${failures.length} problem(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`Scoring help browser test passed: ${checked.length} checks.`);
