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
      // Every sentence is reached: the first at the top of the pad, the last at its end
      // (the pad scrolls within itself where they do not all fit), none past the side. A
      // pixel and a half is the pad's own rounding: the last line was measured 1 px under.
      sentencesAll: hint === null ? 0 : hint.querySelectorAll('p').length,
      sentencesWhole: (() => {
        if (edge === undefined || rest === null || shown.length === 0) return shown.length === 0;
        rest.scrollTop = 0;
        const first = shown[0].getBoundingClientRect();
        rest.scrollTop = rest.scrollHeight;
        const last = shown[shown.length - 1].getBoundingClientRect();
        const sideways = shown.some(
          (p) => p.getBoundingClientRect().right > window.innerWidth + 0.5,
        );
        rest.scrollTop = 0;
        return first.top >= edge.top - 0.5 && last.bottom <= edge.bottom + 1.5 && !sideways;
      })(),
      focusOnButton: document.activeElement === button,
      focusIn:
        document.activeElement !== document.body &&
        (document.querySelector('[data-pad]')?.contains(document.activeElement) ?? false),
      startBar: document.querySelector('[data-pad] [data-start-bar]') !== null,
      slotMargin:
        document.querySelector('.court-slot-rest') === null
          ? null
          : getComputedStyle(document.querySelector('.court-slot-rest')).marginInlineEnd,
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
          open.sentences === open.sentencesAll &&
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

    await step(
      `${at}: Escape closes the open help first, keeps focus on "?", keeps Start clock`,
      async () => {
        const button = page.locator('[data-help-button]');
        const before = await helpNow(page);
        await button.focus();
        await button.press('Enter');
        await twoFrames(page);
        const opened = await helpNow(page);
        await page.keyboard.press('Escape');
        await twoFrames(page);
        const after = await helpNow(page);
        note(
          `${at}: Escape closed the help, the focus is on "?" and Start clock is as it was`,
          opened.expanded === 'true' &&
            after.expanded === 'false' &&
            !after.hintDrawn &&
            after.focusOnButton &&
            after.startBar === before.startBar,
          JSON.stringify({ before: before.startBar, opened: opened.expanded, after }),
        );
        if (before.startBar) {
          await page.keyboard.press('Escape');
          await twoFrames(page);
          note(
            `${at}: with the help closed, Escape still hides Start clock`,
            !(await helpNow(page)).startBar,
          );
        }
      },
    );

    await step(`${at}: a tap on a player closes the help, and focus is not lost`, async () => {
      const button = page.locator('[data-help-button]');
      await button.tap();
      await twoFrames(page);
      note(`${at}: the help is open`, (await helpNow(page)).expanded === 'true');
      await c.tile('home', 7).tap();
      await c.pad.locator('[data-options]').waitFor();
      const seen = await helpNow(page);
      note(
        `${at}: the player's buttons replace the help (it would cover them), which stays closed after`,
        !seen.hintDrawn && !seen.button,
        JSON.stringify(seen),
      );
      await page.keyboard.press('Escape');
      await c.pad.locator('[data-rest]').waitFor();
      const back = await helpNow(page);
      note(`${at}: back at rest the help is closed`, back.expanded === 'false' && !back.hintDrawn);
      // The help gives its place away while "?" has the focus (as a notice does): the
      // focus goes into the pad, never to the page's body.
      await page.evaluate(() => document.querySelector('[data-help-button]').focus());
      await page.evaluate(() =>
        document
          .querySelector('[data-scoring] [data-side="home"][data-player], [data-player]')
          // detail 1: a pointer's click, not the keyboard's, so nothing sets the focus
          .dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })),
      );
      await c.pad.locator('[data-options]').waitFor();
      await twoFrames(page);
      note(`${at}: the focus is in the pad, not on the page`, (await helpNow(page)).focusIn);
      await page.keyboard.press('Escape');
      await c.pad.locator('[data-rest]').waitFor();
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

    await step(`${at}: no margin kept for a "?" that is not there`, async () => {
      const id = await c.tile('home', 3).getAttribute('data-player');
      await context.setOffline(true);
      await c.tile('home', 3).tap();
      await c.pad.locator(`[data-options="${id}"]`).waitFor();
      await c.pad.locator('[data-act="p1"]').tap();
      await c.root.locator('[data-saved-banner][data-state="waiting"]').waitFor();
      await c.pad.locator('[data-rest]').waitFor();
      await twoFrames(page);
      if (size.width < 700) {
        note(`${at}: the latest play's line is drawn`, await c.latest.isVisible());
        const margin = () =>
          page.evaluate(
            () => getComputedStyle(document.querySelector('.court-slot-rest')).marginInlineEnd,
          );
        note(`${at}: with the "?" beside it the line gives up 52 px`, (await margin()) === '52px');
        // The "?" is taken out of the page, as a notice takes its place: no margin is kept.
        await page.evaluate(() => document.querySelector('[data-help]').remove());
        const without = await margin();
        note(`${at}: with no "?" the line keeps no margin for it`, without === '0px', without);
      }
      await context.setOffline(false);
      await c.saved();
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
