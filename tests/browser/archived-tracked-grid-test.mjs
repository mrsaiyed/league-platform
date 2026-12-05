// Step 2.327 (S-356): in an archived league a tracked game's box score is still viewable
// as it was tracked, and a cancelled game says it has no box score, in a real browser at
// phone width, against the web app on its made-up stand-in (APP_ENV=test). Nothing leaves
// this computer; every team, game and person is made up. Builds the app first unless given
// --no-build.
//
// - The owner of the archived league (Old Meadow) opens Games, its eleventh round, and the
//   tracked game (Maples 53, Nettles 39) by the list's own "Box score" link, then its "See
//   the box score as it was tracked" link: the grid's page shows the players' lines with
//   every box locked, and no save, no "End the game again" and no way to the scoring
//   screen.
// - The same round's cancelled game, by its own link: its page says it has no box score,
//   with no grid and no save.
// - Accessibility checks (T-186) and no sideways scrolling at phone width (A-2).
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  openStaffMenu,
  startNext,
  waitFor,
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
    failures.push(`${name}: ${String(error?.message ?? error).split('\n')[0]}`);
  }
};

const league = 'old-meadow';
const roundEleven = 'r-01900000-0000-7000-8000-0000b600000b';
const trackedGame = '01900000-0000-7000-8000-0000b2049445';
const cancelledGame = '01900000-0000-7000-8000-0000b2049446';
const gridLine =
  'This league is archived or suspended, so this box score can be viewed but not changed.';
const cancelledLine = 'This game was cancelled, so it has no box score.';
const phone = { width: 390, height: 844 };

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

const part = (page, title) =>
  page.locator('section.ui-section').filter({
    has: page.getByRole('heading', { level: 2, name: title, exact: true }),
  });

/** Signed in as the owner, Games, the eleventh round: the round's list. */
async function eleventhRound(page) {
  await page.goto(`${origin}/${league}/admin`);
  await openStaffMenu(page);
  await Promise.all([
    page.waitForURL((url) => url.pathname === `/${league}/admin/games`),
    page
      .getByRole('navigation', { name: 'Admin areas' })
      .locator(`a[href="/${league}/admin/games"]`)
      .click(),
  ]);
  await page.getByRole('link', { name: 'Earlier games', exact: true }).first().click();
  await Promise.all([
    page.waitForURL((url) => url.searchParams.get('round') === roundEleven),
    part(page, 'Earlier games').locator('select[name="round"]').selectOption(roundEleven),
  ]);
  await part(page, 'Earlier games')
    .locator('#earlier-round')
    .filter({ hasText: /^Round 11, / })
    .waitFor();
}

/** The game's own "Box score" link on the round's list, followed; the page's answer. */
async function openByLink(page, gameId) {
  const row = part(page, 'Earlier games').locator(`li[id="game-${gameId}"]`);
  const link = row.getByRole('link', { name: 'Box score', exact: true });
  note(
    `the list links game ${gameId.slice(-4)} by its own "Box score" link`,
    (await link.count()) === 1,
  );
  const [response] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === `/${league}/admin/games/${gameId}`),
    link.click(),
  ]);
  await page.waitForURL((url) => url.pathname === `/${league}/admin/games/${gameId}`);
  return response.status();
}

async function phoneChecks(page, where) {
  const problems = await accessibilityProblems(page);
  note(`accessibility: ${where}`, problems.length === 0, problems.join('; '));
  const [width, inner] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  note(`no sideways scrolling at phone width: ${where}`, width <= inner, `${width} > ${inner}`);
}

const ownerPage = async () => {
  const context = await browser.newContext({ viewport: phone });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return { context, page };
};

if (browser) {
  await step("the owner views an archived league's tracked game as it was tracked", async () => {
    const { context, page } = await ownerPage();
    try {
      await eleventhRound(page);
      note(
        "the tracked game's box score page answers 200",
        (await openByLink(page, trackedGame)) === 200,
      );
      const view = page.getByRole('link', {
        name: 'See the box score as it was tracked',
        exact: true,
      });
      note('its box score page links the grid as it was tracked', (await view.count()) === 1);
      const gridPath = `/${league}/admin/games/${trackedGame}/edit`;
      const [response] = await Promise.all([
        page.waitForResponse((r) => new URL(r.url()).pathname === gridPath),
        view.click(),
      ]);
      await page.waitForURL((url) => url.pathname === gridPath);
      note('the grid page answers 200', response.status() === 200, String(response.status()));
      const title = await page.getByRole('heading', { level: 1 }).first().textContent();
      note(
        'its heading is the box score of the game',
        title === 'Box score: Nettles at Maples',
        String(title),
      );
      note(
        'one line says why nothing can be changed',
        (await page.getByText(gridLine, { exact: true }).count()) === 1,
      );
      const boxes = page.locator('main input:not([type="hidden"])');
      const count = await boxes.count();
      const enabled = await boxes.evaluateAll(
        (all) => all.filter((b) => !b.disabled && !b.readOnly).length,
      );
      note(
        'the lines are shown in boxes, every one locked',
        count > 0 && enabled === 0,
        `${count} boxes, ${enabled} open`,
      );
      // The tracked plays are there: Ada Maple's seventeen threes are 51 points.
      const cells = await page
        .locator('main')
        .evaluate((m) =>
          [...m.querySelectorAll('td, th, input')].map((c) =>
            ('value' in c && c.value !== '' ? c.value : (c.textContent ?? '')).trim(),
          ),
        );
      note(
        "the tracked plays' points are shown (51 and 39)",
        cells.includes('51') && cells.includes('39'),
        cells.slice(0, 40).join('|'),
      );
      note(
        'no save is offered',
        (await page.getByRole('button', { name: 'Save the changes' }).count()) === 0,
      );
      note(
        'no "Save it anyway"',
        (await page.getByRole('button', { name: 'Save it anyway' }).count()) === 0,
      );
      note(
        'no end again is offered',
        (await page.getByRole('button', { name: 'End the game again' }).count()) === 0,
      );
      note(
        'no submit button at all in the page',
        (await page.locator('main button[type="submit"], main input[type="submit"]').count()) === 0,
      );
      // The scoring screen's link sits in the grid's "lower a score" line (data-grid-lower).
      note(
        'no way to the scoring screen',
        (await page.locator('main [data-grid-lower]').count()) === 0,
      );
      await phoneChecks(page, 'archived tracked grid');
    } finally {
      await context.close();
    }
  });

  await step("the owner opens an archived league's cancelled game: no box score", async () => {
    const { context, page } = await ownerPage();
    try {
      await eleventhRound(page);
      note(
        "the cancelled game's page answers 200",
        (await openByLink(page, cancelledGame)) === 200,
      );
      const said = page.locator('[data-no-box-score="cancelled"]');
      note(
        'its page says it has no box score',
        (await said.count()) === 1 && (await said.textContent()) === cancelledLine,
      );
      note(
        'no score boxes',
        (await page
          .locator('main input[type="number"], main input[inputmode="numeric"]')
          .count()) === 0,
      );
      note(
        'no save is offered',
        (await page.getByRole('button', { name: 'Save box score and make it final' }).count()) ===
          0,
      );
      note(
        'no "Put this game back" in an archived league',
        (await page.getByRole('button', { name: 'Put this game back' }).count()) === 0,
      );
      await phoneChecks(page, 'archived cancelled game');
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Archived tracked grid browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Archived tracked grid browser test passed (${checked.length} checks).`);
