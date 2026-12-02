// Step 2.172 (audit 2.106, findings L5 and L8): a visitor at 390 wide looking back at a
// past season. The line under the header says which season it is and links back to the
// current one; the menu keeps the season; the picker on a team's page stays on the team when
// it played that season; the open menu closes when the page is tapped; an address typed
// with capitals works; a round opened stays open after Back from a game. The made-up world;
// `--no-build` uses the build already there. Pictures go to `.local/` (never committed).
import {
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  worldAtNoon,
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
    failures.push(
      `${name}: ${String(error?.message ?? error)
        .split('\n')
        .slice(0, 4)
        .join(' | ')}`,
    );
  }
};

const phone = { width: 390, height: 844 };
const picture = (name) => `.local/2.172-${name}.png`;

/** A visitor's page at phone width. */
async function visitor() {
  const context = await browser.newContext({ viewport: phone });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return { context, page };
}

const menu = (page) => page.locator('details.site-menu');
async function openMenu(page) {
  await menu(page).locator('summary').click();
  await menu(page).locator('nav').waitFor();
}

/** Chooses a season in the header's picker, the way a visitor does at phone width. */
async function chooseSeason(page, slug) {
  const select = page.locator('#site-season');
  if (!(await select.isVisible())) await openMenu(page);
  const show = page.locator('.site-season button[type="submit"]');
  const there = (url) => url.searchParams.get('season') === slug;
  await select.selectOption(slug);
  // The page's script may send the choice itself; only when it has not is Show tapped. The
  // check that counts is the last wait, with the test's own time limit.
  const sent = await page.waitForURL(there, { timeout: 3000 }).then(
    () => true,
    () => false,
  );
  if (!sent) await show.click();
  await page.waitForURL(there);
}

const pastLine = (page) => page.locator('[data-past-season]');
const wideness = (page) => page.evaluate(() => document.documentElement.scrollWidth);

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
const now = worldAtNoon();
// Spring 2026's games are 100 and 93 days before the world's today (stand-in-world-seed.ts):
// each of its dates must end with exactly its own year (fix 1).
const springYears = [100, 93].map((days) =>
  String(new Date(Date.parse(now) - days * 86_400_000).getUTCFullYear()),
);
const shortDate =
  /(?<![A-Za-z])(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}(?:, (\d{4}))?/g;
/** Every short date in `text` carries one of Spring 2026's years; at least one date. */
const datesWithYear = (text) => {
  const found = [...text.matchAll(shortDate)];
  return found.length > 0 && found.every((m) => springYears.includes(m[1] ?? ''));
};
if (built) {
  server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    LOCAL_NOW: now,
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

if (browser) {
  await step('a past season says so, and the menu keeps it (visitor/f02, f03)', async () => {
    const { context, page } = await visitor();
    try {
      await page.goto(`${origin}/north-valley/standings`);
      note('the current season has no past-season line', (await pastLine(page).count()) === 0);
      await chooseSeason(page, 'spring-2026');
      const line = (await pastLine(page).textContent()) ?? '';
      note(
        'the line says which season',
        line.includes('You are looking at Spring 2026.') &&
          line.includes('Go to the current season.'),
        line,
      );
      const standings = (await page.locator('main').textContent()) ?? '';
      note("the latest results' dates end with their year", datesWithYear(standings), standings);
      await page.screenshot({ path: picture('past-standings') });
      await openMenu(page);
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/north-valley/schedule'),
        menu(page).getByRole('link', { name: 'Schedule' }).click(),
      ]);
      note(
        'Schedule in the menu stays in the season',
        new URL(page.url()).searchParams.get('season') === 'spring-2026',
        page.url(),
      );
      note('the line is still there', (await pastLine(page).count()) === 1);
      const main = (await page.locator('main').textContent()) ?? '';
      note('its dates end with their year', datesWithYear(main), main.slice(0, 400));
      note('nothing wider than the phone', (await wideness(page)) <= phone.width);
      await page.screenshot({ path: picture('past-schedule'), fullPage: true });
      await Promise.all([
        page.waitForURL((url) => !url.searchParams.has('season')),
        pastLine(page).getByRole('link', { name: 'Go to the current season.' }).click(),
      ]);
      note(
        'the link goes back to the current season',
        new URL(page.url()).pathname === '/north-valley/schedule',
        page.url(),
      );
      note('and the line is gone', (await pastLine(page).count()) === 0);
    } finally {
      await context.close();
    }
  });

  await step("a past season's game says its day with its year (fix 1)", async () => {
    const { context, page } = await visitor();
    try {
      await page.goto(`${origin}/north-valley/schedule?season=spring-2026`);
      // A finished round is drawn folded: the game is gone to by its own link's address.
      const href = await page.locator('main a[href*="/games/"]').first().getAttribute('href');
      if (href === null) throw new Error('no game link on the past schedule');
      await page.goto(new URL(href, origin).toString());
      const main = (await page.locator('main').textContent()) ?? '';
      const day = /(?:Ended|Was set for|Played) \w+day, \w+ \d{1,2}, (\d{4})/.exec(main);
      note(
        "the game's day ends with its year",
        day !== null && springYears.includes(day[1] ?? ''),
        main.slice(0, 300),
      );
    } finally {
      await context.close();
    }
  });

  await step("the picker on a team's page stays on the team (visitor/f07)", async () => {
    const { context, page } = await visitor();
    try {
      await page.goto(`${origin}/north-valley/teams/falcons`);
      await chooseSeason(page, 'spring-2026');
      note(
        'a team that played the season keeps its page',
        new URL(page.url()).pathname === '/north-valley/teams/falcons',
        page.url(),
      );
      const text = (await page.locator('main').textContent()) ?? '';
      note('a finished season says no "coming up"', !text.includes('No games are coming up'));
      await page.goto(`${origin}/north-valley/teams/owls`);
      await chooseSeason(page, 'spring-2026');
      note(
        "a team that did not play it goes to that season's Teams list",
        new URL(page.url()).pathname === '/north-valley/teams' &&
          new URL(page.url()).searchParams.get('season') === 'spring-2026',
        page.url(),
      );
    } finally {
      await context.close();
    }
  });

  await step('the open menu closes when the page is tapped (visitor/h03)', async () => {
    const { context, page } = await visitor();
    try {
      await page.goto(`${origin}/north-valley/standings`);
      await openMenu(page);
      note('the menu is open', (await menu(page).getAttribute('open')) !== null);
      await page.locator('main').click({ position: { x: 20, y: 300 } });
      await page.waitForFunction(() => !document.querySelector('details.site-menu[open]'));
      note('a tap on the page closed it', true);
    } finally {
      await context.close();
    }
  });

  await step('an address typed with capitals works (visitor/j14)', async () => {
    const { context, page } = await visitor();
    try {
      const answer = await page.goto(`${origin}/North-Valley/Schedule?season=spring-2026`);
      note('it answers', answer?.status() === 200, String(answer?.status()));
      const url = new URL(page.url());
      note('at the address written small', url.pathname === '/north-valley/schedule', page.url());
      note('the choice kept', url.searchParams.get('season') === 'spring-2026');
    } finally {
      await context.close();
    }
  });

  await step('a round stays open after coming back from a game (visitor/e03)', async () => {
    const { context, page } = await visitor();
    try {
      await page.goto(`${origin}/north-valley/schedule`);
      const closed = page.locator('details.ui-group:not([open])').first();
      if ((await closed.count()) === 0) throw new Error('no closed round on the schedule');
      const index = await closed.evaluate((el) =>
        [...document.querySelectorAll('details.ui-group')].indexOf(el),
      );
      await closed.locator('summary').click();
      const round = page.locator('details.ui-group').nth(index);
      await page.waitForFunction(
        (i) => document.querySelectorAll('details.ui-group')[i]?.open,
        index,
      );
      const game = round.locator('a[href*="/games/"]').first();
      await Promise.all([page.waitForURL((url) => url.pathname.includes('/games/')), game.click()]);
      await page.goBack();
      await page.waitForURL((url) => url.pathname === '/north-valley/schedule');
      await page.waitForFunction(
        (i) => document.querySelectorAll('details.ui-group')[i]?.open,
        index,
      );
      note('the round is open again after Back', true);
      // Drawn afresh (not the browser's kept page), it is still open.
      await page.reload();
      await page.waitForFunction(
        (i) => document.querySelectorAll('details.ui-group')[i]?.open,
        index,
      );
      note('and after the page is drawn again', true);
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Past season browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Past season browser test passed (${checked.length} checks).`);
