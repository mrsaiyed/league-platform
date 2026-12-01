// Step 2.129 part 1: the admin home's "To do" counts a schedule change not yet published
// and its button lands on that season's schedule. With scripts off, at phone width (390),
// the made-up owner reads the home (no "not published" line), adds a game to the schedule's
// draft (date and time given), comes back to the home and is told one change is not
// published; its button opens the schedule of the season. On the web app's made-up stand-in
// (APP_ENV=test); nothing leaves this computer. Builds the app first unless given
// --no-build. Things are found by their own `data-…` marks. A game with no date yet, which
// no screen makes, is put in a round of the current season by LOCAL_UNDATED_GAME: the home
// says one game has no time yet, and its button lands on the schedule too. Part 2: the
// owner's "Recent activity" at 390 and 1280 (one to ten lines, a link to the whole log), and
// a scheduler's home with no activity and no walk-up line. LOCAL_WALK_UP gives North Valley
// one walk-up player with no age: the owner's home says so and its button lands on People's
// list of walk-ups, which names them; the scheduler's home has no such line. The walk-up has a
// box score line: "Send to the bin" is refused with its sentence, scripts off (what was typed
// stays) and on, where "Confirm" then ends the review (step 2.71).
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
    LOCAL_WALK_UP: 'north-valley',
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

    // Part 2: "Recent activity" for who may read the log, at 390 and 1280; never for a
    // scheduler, who has neither the log nor People (no walk-up line either).
    for (const [who, token, width] of [
      // The owner at 1280 first: at 390 the walk-up is confirmed (step 2.71), which is then
      // the newest line of the log.
      ['owner', 'local-owner-token', 1280],
      ['owner', 'local-owner-token', 390],
      ['scheduler', 'local-scheduler-token', 390],
    ]) {
      at = `recent activity, ${who} at ${width}`;
      const seen = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width, height: 844 },
      });
      await seen.addCookies([{ name: 'srl_session', value: token, url: origin }]);
      const home = await seen.newPage();
      home.setDefaultTimeout(60_000);
      await home.goto(`${origin}/north-valley/admin`);
      const recent = home.locator('[data-recent-activity]');
      let walkUpSays = 'no line';
      const entries = recent.locator('li[data-entry]');
      if (who === 'owner') {
        note(`${who} ${width}: has "Recent activity"`, (await recent.count()) === 1);
        const count = await entries.count();
        note(`${who} ${width}: one to ten lines`, count >= 1 && count <= 10, String(count));
        const newest = (await entries.first().textContent()) ?? '';
        note(
          `${who} ${width}: the newest line is the game just added to the draft`,
          newest.includes('Added a game to the schedule draft'),
          newest,
        );
        const link = recent.locator('a', { hasText: 'See the whole activity log' });
        note(
          `${who} ${width}: it links to the log`,
          (await link.getAttribute('href')) === '/north-valley/admin/settings/activity',
          (await link.getAttribute('href')) ?? 'none',
        );
        const walkUp = home.locator('[data-todo] li[data-todo-kind="walk-ups"]');
        walkUpSays =
          (await walkUp.count()) === 1 ? ((await walkUp.textContent()) ?? '') : 'no line';
        note(
          `${who} ${width}: one walk-up player to review`,
          walkUpSays.includes('One walk-up player to review: age not recorded'),
          walkUpSays,
        );
        const wide = await home.evaluate(() => document.documentElement.scrollWidth);
        note(`${who} ${width}: no sideways scroll`, wide <= width, String(wide));
      } else {
        note(`${who}: has a "To do"`, (await home.locator('[data-todo]').count()) === 1);
        note(`${who}: no "Recent activity"`, (await recent.count()) === 0);
        note(
          `${who}: no walk-up line`,
          (await home.locator('[data-todo-kind="walk-ups"]').count()) === 0,
        );
        note(`${who}: no log entry anywhere`, (await home.locator('[data-entry]').count()) === 0);
      }
      await home.screenshot({ path: `.local/admin-home-${who}-${width}.png`, fullPage: true });
      if (who === 'owner' && width === 390 && walkUpSays !== 'no line') {
        at = 'the walk-up button';
        await Promise.all([
          home.waitForEvent('load'),
          home.locator('[data-todo] li[data-todo-kind="walk-ups"] a').click(),
        ]);
        const landed = new URL(home.url());
        note(
          "the walk-up button lands on People's list of walk-ups",
          landed.pathname === '/north-valley/admin/people' &&
            landed.searchParams.get('added') === 'table',
          home.url(),
        );
        note(
          'that list names the walk-up',
          ((await home.locator('main').textContent()) ?? '').includes('Walker Upton'),
        );
        // Step 2.71: the same list holds the review of players added at the scorer's table:
        // the walk-up with their number, team and game, and "Confirm" ends the review.
        const line = home.locator('[data-table-review] li[data-walk-up]');
        const lineSays = (await line.count()) === 1 ? ((await line.textContent()) ?? '') : '';
        note(
          'the review list shows the walk-up with their number and game',
          lineSays.includes('#99') && lineSays.includes('Added at the game of'),
          lineSays,
        );
        note(
          'the review list holds their name, as stored, in its boxes',
          (await line.locator('input[name="firstName"]').inputValue()) === 'Walker',
        );
        const pageWide = await home.evaluate(() => document.documentElement.scrollWidth);
        note('the review list fits 390 wide', pageWide <= 390, String(pageWide));
        // The walk-up has a box score line (S-261): with scripts off, "Send to the bin" is
        // refused with its sentence beside the buttons, and what was typed stays.
        await line.locator('input[name="firstName"]').fill('Walt Typed');
        await Promise.all([
          home.waitForEvent('load'),
          line.locator('button[name="do"][value="bin"]').click(),
        ]);
        const kept = home.locator('[data-table-review] li[data-walk-up]');
        const refusedSays = await kept
          .locator('[data-refused="has-lines"]')
          .textContent()
          .catch(() => 'no sentence');
        note(
          'scripts off: "Send to the bin" is refused for a walk-up with a box score line, said why',
          (refusedSays ?? '').includes('Not sent to the bin. This player has numbers in a game'),
          refusedSays ?? '',
        );
        note(
          'scripts off: after the refusal the box keeps what was typed',
          (await kept.locator('input[name="firstName"]').inputValue()) === 'Walt Typed',
        );
        note(
          'scripts off: the refused walk-up is still listed',
          ((await kept.textContent()) ?? '').includes('#99'),
        );
        // With scripts on, the button pressed is what reaches the action (its `do` value):
        // "Send to the bin" is refused with the bin's own sentence, "Confirm" confirms.
        const live = await browser.newContext({ viewport: { width, height: 844 } });
        await live.addCookies([{ name: 'srl_session', value: token, url: origin }]);
        const on = await live.newPage();
        on.setDefaultTimeout(60_000);
        await on.goto(`${origin}/north-valley/admin/people?added=table`);
        const onLine = on.locator('[data-table-review] li[data-walk-up]');
        await onLine.locator('button[name="do"][value="bin"]').click();
        const onRefused = onLine.locator('[data-refused="has-lines"]');
        await onRefused.waitFor({ timeout: 30_000 });
        note(
          'scripts on: "Send to the bin" reaches the action as the bin, and is refused why',
          ((await onRefused.textContent()) ?? '').includes('Not sent to the bin.'),
        );
        await onLine.locator('button[name="do"][value="confirm"]').click();
        const confirmed = on.locator('[data-walk-up-reviewed]');
        await confirmed.waitFor({ timeout: 30_000 });
        note(
          'scripts on: "Confirm" reaches the action and ends the review, said once',
          ((await confirmed.textContent()) ?? '').includes('Confirmed: Walker Upton') &&
            (await on.locator('[data-table-review] li[data-walk-up]').count()) === 0,
          (await confirmed.count()) === 1 ? ((await confirmed.textContent()) ?? '') : 'no notice',
        );
        await live.close();
      }
      await seen.close();
    }

    // A program's admin has League settings in the menu but may not read the league's
    // log (access.search_activity asks activity.read for the whole league): no "Recent
    // activity", so a later read scoped to the program or a dropped refusal shows here.
    at = "recent activity, a program's admin";
    const programSeen = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1280, height: 844 },
    });
    await programSeen.addCookies([
      { name: 'srl_session', value: 'local-program-admin-token', url: origin },
    ]);
    const programHome = await programSeen.newPage();
    programHome.setDefaultTimeout(60_000);
    await programHome.goto(`${origin}/quiet-pines/admin`);
    note(
      "a program's admin: the menu has League settings",
      (await programHome.locator('a[href="/quiet-pines/admin/settings"]').count()) >= 1,
    );
    note(
      'a program\'s admin: no "Recent activity"',
      (await programHome.locator('[data-recent-activity]').count()) === 0,
    );
    note(
      "a program's admin: no log entry anywhere",
      (await programHome.locator('[data-entry]').count()) === 0,
    );
    await programSeen.close();

    // A laptop 800 high, a league not published (its "Not published" mark above the menu):
    // the side menu's areas all fit, so "League settings" is not left fading at its foot.
    at = 'the side menu at 800 high';
    const laptop = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1280, height: 800 },
    });
    await laptop.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const side = await laptop.newPage();
    side.setDefaultTimeout(60_000);
    await side.goto(`${origin}/quiet-pines/admin`);
    const menu = await side.evaluate(() => {
      const nav = document.querySelector('.staff-side .staff-nav');
      const links = [...(nav?.querySelectorAll('a') ?? [])];
      const last = links.at(-1);
      return {
        marked: document.querySelector('.staff-side .staff-status') !== null,
        scrolls: nav === null ? true : nav.scrollHeight > nav.clientHeight,
        last: last?.textContent ?? '',
        lastInView:
          nav !== null &&
          last !== undefined &&
          last.getBoundingClientRect().bottom <= nav.getBoundingClientRect().bottom,
      };
    });
    note('800 high: the unpublished league has its mark above the menu', menu.marked);
    note('800 high: the menu does not scroll', !menu.scrolls);
    note(
      '800 high: "League settings" is whole, above the fade',
      menu.last.includes('League settings') && menu.lastInView,
      JSON.stringify(menu),
    );
    await laptop.close();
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
