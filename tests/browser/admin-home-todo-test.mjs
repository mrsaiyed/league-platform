// Step 2.129 part 1: the admin home's "To do" counts a schedule change not yet published
// and its button lands on that season's schedule. With scripts off, at phone width (390),
// the made-up owner reads the home (no "not published" line), adds a game to the schedule's
// draft (date and time given), comes back to the home and is told one change is not
// published; its button opens the schedule of the season. On the web app's made-up stand-in
// (APP_ENV=test); nothing leaves this computer. Builds the app first unless given
// --no-build. Things are found by their own `data-…` marks. A game with no date yet, which
// no screen makes, is put in a round of the current season by LOCAL_UNDATED_GAME: the home
// says one game has no time yet, and its button lands on the schedule too.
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
  const server = startNext(['start', '--port', port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    LOCAL_UNDATED_GAME: 'north-valley',
  });
  let browser;
  let at = 'starting';
  try {
    await waitFor(`${origin}/`, server);
    browser = await launch();
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: screen });
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    const unpublished = page.locator('[data-todo] li[data-todo-kind="unpublished"]');

    at = 'the home before';
    await page.goto(`${origin}/north-valley/admin`);
    note('the home has a "To do"', (await page.locator('[data-todo]').count()) === 1);
    note('no change waits before', (await unpublished.count()) === 0);
    const noTime = page.locator('[data-todo] li[data-todo-kind="no-time"]');
    note(
      'it says one game has no time yet',
      ((await noTime.textContent()) ?? '').includes('One game has no time yet'),
      (await noTime.textContent()) ?? '',
    );
    await Promise.all([page.waitForEvent('load'), noTime.locator('a').click()]);
    note(
      'the "no time" button lands on the schedule',
      new URL(page.url()).pathname === '/north-valley/admin/schedule',
      page.url(),
    );

    at = 'a game added to the draft';
    await page.goto(`${origin}/north-valley/admin/schedule`);
    const round = page
      .locator('section[data-round]', {
        has: page.locator('li[data-game] summary', { hasText: 'Edit this game' }),
      })
      .first();
    const add = round.locator('details[data-add-game]');
    await add.locator('summary').click();
    await add.locator('select[name=homeTeamId]').selectOption({ index: 1 });
    await add.locator('select[name=awayTeamId]').selectOption({ index: 2 });
    await add.locator('input[name=time]').fill('22:30');
    await Promise.all([
      page.waitForEvent('load'),
      add.getByRole('button', { name: 'Add game' }).click(),
    ]);
    note('the draft says it saved', (await page.locator('#saved').count()) >= 1);
    const scheduleAddress = new URL(page.url()).pathname;

    at = 'the home after';
    await page.goto(`${origin}/north-valley/admin`);
    note('one change waits', (await unpublished.count()) === 1);
    note(
      'it says one change is not published',
      ((await unpublished.textContent()) ?? '').includes('One schedule change is not published'),
      (await unpublished.textContent()) ?? '',
    );
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    note('no sideways scroll at 390', wide <= screen.width, String(wide));
    await Promise.all([page.waitForEvent('load'), unpublished.locator('a').click()]);
    const landed = new URL(page.url());
    note('its button lands on the schedule', landed.pathname === scheduleAddress, landed.href);
    note('the schedule shows the draft', (await page.locator('[data-draft-count]').count()) === 1);
    await context.close();
  } catch (error) {
    failures.push(`${at}: ${whatWentWrong(error)}`);
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`admin-home-todo: ${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`admin-home-todo: ${checked.length} checks passed.`);
