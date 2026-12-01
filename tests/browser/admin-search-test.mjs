// Step 2.129 part 1: the admin home's search box (T-869, T-870). With scripts off, at phone
// width (390), the owner asks for "hawks" in a season and is answered with the team, its
// games, each a link to its admin screen, the words kept in the box and out of the address,
// the season kept; an email typed in never reaches the address; a reload forgets the words;
// a scheduler asking the same is given the games
// and no team; a scorekeeper sees no search box at all (their home is their games). On the
// web app's made-up stand-in (APP_ENV=test); nothing leaves this computer. Builds the app
// first unless given --no-build. Things are found by their own `data-…` marks.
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

let built = true;
if (!process.argv.includes('--no-build')) {
  built = await buildNext();
  if (!built) failures.push('next build failed or took over 10 minutes');
}
const screen = { width: 390, height: 844 };

if (built) {
  const origin = `http://localhost:${await freePort()}`;
  const port = new URL(origin).port;
  const server = startNext(['start', '--port', port], { APP_ENV: 'test', PUBLIC_BASE_URL: origin });
  let browser;
  let at = 'starting';
  try {
    await waitFor(`${origin}/`, server);
    browser = await launch();
    const as = async (who) => {
      const context = await browser.newContext({ javaScriptEnabled: false, viewport: screen });
      await context.addCookies([{ name: 'srl_session', value: `local-${who}-token`, url: origin }]);
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      return { context, page };
    };
    // Types `words` into the box and sends them; the page the browser lands on.
    const ask = async (page, words) => {
      await page.locator('[data-admin-search] input[name="q"]').fill(words);
      await Promise.all([
        page.waitForEvent('load'),
        page.locator('[data-admin-search] button[type="submit"]').click(),
      ]);
    };

    at = 'the owner searches';
    const owner = await as('owner');
    await owner.page.goto(`${origin}/north-valley/admin?season=fall-2026`);
    const box = owner.page.locator('[data-admin-search] input[name="q"]');
    note('the owner has the search box', (await box.count()) === 1);
    await ask(owner.page, '  HAWKS ');
    const landed = new URL(owner.page.url());
    note('the words stay out of the address', !/hawks/i.test(landed.href), landed.href);
    note('the season is kept', landed.searchParams.get('season') === 'fall-2026', landed.href);
    note('the words are kept in the box', (await box.inputValue()) === 'HAWKS');
    const teams = owner.page.locator('[data-found-team] a');
    const games = owner.page.locator('[data-found-game] a');
    note('the owner is given the team', (await teams.count()) >= 1);
    note('the owner is given its games', (await games.count()) >= 1);
    const teamHref = (await teams.first().getAttribute('href')) ?? '';
    note(
      'a team links to its admin page',
      /^\/north-valley\/admin\/teams\/[^/?#]+$/.test(teamHref),
      teamHref,
    );
    const gameHref = (await games.first().getAttribute('href')) ?? '';
    note(
      'a game links to its admin page',
      /^\/north-valley\/admin\/games\/[^/?#]+$/.test(gameHref),
      gameHref,
    );
    note(
      'every game named has the words in a team',
      (await games.allInnerTexts()).every((text) => /hawks/i.test(text)),
    );
    const wide = await owner.page.evaluate(() => document.documentElement.scrollWidth);
    await Promise.all([owner.page.waitForEvent('load'), teams.first().click()]);
    note('the team link lands on the team', owner.page.url().endsWith(teamHref), owner.page.url());
    await owner.page.goto(`${origin}/north-valley/admin`);
    await ask(owner.page, 'zzzz-nothing');
    note('nothing found says so', (await owner.page.locator('[data-search-none]').count()) === 1);
    await ask(owner.page, 'leo.fischer@example.test');
    note(
      'an email stays out of the address',
      !/example|%40|@/.test(owner.page.url()),
      owner.page.url(),
    );
    note('an email is kept in the box', (await box.inputValue()) === 'leo.fischer@example.test');
    await owner.page.reload();
    note('a reload forgets the words', (await box.inputValue()) === '');
    note(
      'a reload searches nothing',
      (await owner.page.locator('[data-search-none]').count()) === 0,
    );
    note('no sideways scroll at 390', wide <= screen.width, String(wide));
    await owner.context.close();

    at = 'a scheduler searches';
    const scheduler = await as('scheduler');
    await scheduler.page.goto(`${origin}/north-valley/admin`);
    await ask(scheduler.page, 'hawks');
    note(
      'the scheduler is given the games',
      (await scheduler.page.locator('[data-found-game]').count()) >= 1,
    );
    note(
      'the scheduler is given no team',
      (await scheduler.page.locator('[data-found-team]').count()) === 0,
    );
    note(
      'the scheduler is given no person',
      (await scheduler.page.locator('[data-found-person]').count()) === 0,
    );
    await scheduler.context.close();

    at = 'a scorekeeper';
    const scorekeeper = await as('scorekeeper');
    await scorekeeper.page.goto(`${origin}/north-valley/admin`);
    note(
      'a scorekeeper has no search box',
      (await scorekeeper.page.locator('[data-admin-search]').count()) === 0,
    );
    await scorekeeper.context.close();
  } catch (error) {
    failures.push(`${at}: ${whatWentWrong(error)}`);
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`admin-search: ${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`admin-search: ${checked.length} checks passed.`);
