// Steps 2.302 and 2.303 (S-298): Admin → Schedule's "Playoffs" switch marks a round, asks a
// reason once a game of it is decided, and takes the mark off; the public standings say they
// count the regular season only, and a game of a marked round says "Playoffs" on its page;
// the statistics page, a player's page and a team's statistics offer "Regular season ·
// Playoffs · All", starting on the regular season.
// In a real browser at phone width (390), with scripts off (plain forms) and on, on the web
// app's made-up stand-in (APP_ENV=test); nothing leaves this computer and every team and
// game is made up. Builds the app first unless given --no-build; --dev runs `next dev`.
// Things are found by their own `data-…` marks.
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

const dev = process.argv.includes('--dev');
let built = true;
if (!dev && !process.argv.includes('--no-build')) {
  built = await buildNext();
  if (!built) failures.push('next build failed or took over 10 minutes');
}
const screen = { width: 390, height: 844 };

if (built) {
  const origin = `http://localhost:${await freePort()}`;
  const port = new URL(origin).port;
  const server = startNext(dev ? ['dev', '--port', port] : ['start', '--port', port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
  });
  let browser;
  let at = 'starting';
  try {
    await waitFor(`${origin}/`, server);
    browser = await launch();
    const plain = await browser.newContext({ javaScriptEnabled: false, viewport: screen });
    await plain.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await plain.newPage();
    page.setDefaultTimeout(dev ? 120_000 : 60_000);
    const tap = async (locator) => {
      await Promise.all([page.waitForEvent('load'), locator.click()]);
    };
    const schedule = `${origin}/north-valley/admin/schedule`;

    at = 'the switch is drawn on a round with published games';
    await page.goto(schedule);
    const switches = page.locator('[data-playoffs]');
    note('a round offers "Playoffs"', (await switches.count()) > 0);
    // A round with a decided game: the switch asks why (S-7).
    const asking = page.locator('[data-playoffs]:has(input[name="reason"])').first();
    note('a round with a decided game asks a reason', (await asking.count()) === 1);
    const roundId = await asking.getAttribute('data-playoffs');
    const mine = () => page.locator(`[data-playoffs="${roundId}"]`);
    note(
      'the switch sits in its own round',
      (await page.locator(`section[data-round="${roundId}"] [data-playoffs]`).count()) === 1,
    );
    const gameId = await page
      .locator(`section[data-round="${roundId}"] [data-game]`)
      .first()
      .getAttribute('data-game');

    at = 'a reason of spaces only is refused in words';
    await mine().locator('input[name="reason"]').fill('   ');
    await tap(mine().locator('button[type="submit"]'));
    note(
      'refused: a decided game needs a reason',
      (await mine().innerText()).includes('already decided'),
      await mine().innerText(),
    );
    note('nothing was marked', !(await mine().innerText()).includes('is marked Playoffs'));

    at = 'marking with a reason';
    await mine().locator('input[name="reason"]').fill('Week 7 was the playoffs.');
    await tap(mine().locator('button[type="submit"]'));
    const said = await mine().innerText();
    note('said at the round: marked', said.includes('is marked Playoffs'), said);
    note('the round shows "Playoffs"', /\bPlayoffs\b/.test(said));
    note('the switch now takes the mark off', said.includes('Take off the Playoffs mark'));
    note('the address holds no answer', !/[?&](done|saved|problem)=/.test(page.url()), page.url());
    await page.reload();
    note('said once: a reload says nothing old', !(await mine().innerText()).includes('is marked'));

    at = 'the bracket: four teams laid out with scripts off (step 2.304)';
    const bracket = page.locator('[data-bracket-admin]');
    note('Admin → Schedule draws the bracket', (await bracket.count()) === 1);
    note('there is none yet', (await bracket.innerText()).includes('There is no bracket yet'));
    await tap(bracket.getByRole('button', { name: 'Lay out four teams' }));
    const slots = page.locator('[data-bracket-slot]');
    note('three slots', (await slots.count()) === 3, String(await slots.count()));
    note('said at the bracket', (await bracket.innerText()).includes('The bracket is saved.'));
    const finalText = await page.locator('[data-bracket-slot="2-1"]').innerText();
    note(
      'the final waits for its winners',
      /^Final\b/.test(finalText) && finalText.includes('To be decided'),
      finalText,
    );
    note(
      'the semifinals hold the first seeds',
      !(await page.locator('[data-bracket-slot="1-1"]').innerText()).includes('To be decided'),
    );
    at = 'the bracket refuses a slot fed by its own column, keeping what was chosen';
    await bracket.locator('select[name="slot0Home"]').selectOption('winner:1-2');
    await tap(bracket.getByRole('button', { name: 'Save the bracket' }));
    const refusedText = await page.locator('[data-bracket-admin]').innerText();
    note('refused in words', refusedText.includes('an earlier column'), refusedText.slice(0, 300));
    note(
      'the choice is kept',
      (await page.locator('[data-bracket-admin] select[name="slot0Home"]').inputValue()) ===
        'winner:1-2',
    );
    at = 'the bracket takes a game of the round marked Playoffs';
    const gamePick = page.locator('[data-bracket-admin] select[name="slot0Game"]');
    await page.locator('[data-bracket-admin] select[name="slot0Home"]').selectOption('seed:1');
    const offered = await gamePick.locator('option').count();
    note("the marked round's games are offered", offered > 1, String(offered));
    if (offered > 1) {
      const chosen = await gamePick.locator('option').nth(1).getAttribute('value');
      await gamePick.selectOption(chosen ?? '');
      await tap(
        page.locator('[data-bracket-admin]').getByRole('button', { name: 'Save the bracket' }),
      );
      note(
        'saved with its game',
        (await page.locator('[data-bracket-admin] select[name="slot0Game"]').inputValue()) ===
          chosen,
      );
    }

    at = 'the admin bracket form at 390 wide (step 2.304 part b)';
    const cut = await page.evaluate((width) => {
      const form = document.querySelector('[data-bracket-admin]');
      if (form === null) return ['no bracket'];
      return [...form.querySelectorAll('select, button, input:not([type="hidden"]), strong, p')]
        .map((el) => [el, el.getBoundingClientRect()])
        .filter(([, box]) => box.width > 0 && (box.left < 0 || box.right > width))
        .map(([el]) => el.getAttribute('name') ?? el.textContent?.slice(0, 40) ?? el.tagName);
    }, screen.width);
    note('nothing of the bracket form is cut at 390', cut.length === 0, cut.join(', '));
    note(
      'Admin → Schedule is no wider than the phone',
      (await page.evaluate(() => document.documentElement.scrollWidth)) <= screen.width,
    );

    at = "the public schedule's bracket (step 2.304 part b)";
    await page.goto(`${origin}/north-valley/schedule`);
    const shown = page.locator('[data-public-bracket]');
    note('the public schedule shows the bracket', (await shown.count()) === 1);
    if ((await shown.count()) === 1) {
      // The text as sent, not as drawn: a slot's name is drawn in capitals (step 2.316).
      const words = (await shown.textContent()) ?? '';
      note(
        'its slots by name, with scripts off',
        (await shown.locator('[data-bracket-slot]').count()) === 3 &&
          words.includes('Semifinal 1') &&
          words.includes('Final'),
        words,
      );
      note('its final waits for its semifinals', words.includes('To be decided'), words);
    }
    note(
      'the public schedule is no wider than the phone',
      (await page.evaluate(() => document.documentElement.scrollWidth)) <= screen.width,
    );

    at = 'the public pages';
    await page.goto(`${origin}/north-valley/standings`);
    const regular = page.locator('[data-stage="regular"]');
    note('the standings say "Regular season"', (await regular.count()) === 1);
    if ((await regular.count()) === 1) {
      note('in words', ((await regular.textContent()) ?? '').startsWith('Regular season'));
    }
    await page.goto(`${origin}/north-valley/games/${gameId}`);
    const stage = page.locator('[data-stage="playoff"]');
    note('a game of the marked round says "Playoffs"', (await stage.count()) === 1, page.url());

    at = 'the statistics page offers Regular season, Playoffs and All (step 2.303)';
    await page.goto(`${origin}/north-valley/stats`);
    const stagePick = page.locator('select[name="stage"]');
    note('the statistics page offers the stage', (await stagePick.count()) === 1);
    if ((await stagePick.count()) === 1) {
      note('it starts on the regular season', (await stagePick.inputValue()) === 'regular');
      const words = await stagePick.locator('option').allTextContents();
      note('in words', words.join('|') === 'Regular season|Playoffs|All', words.join('|'));
      await stagePick.selectOption('playoff');
      await tap(page.locator('form:has(select[name="stage"]) button[type="submit"]'));
      note('the choice is kept in the address', /[?&]stage=playoff\b/.test(page.url()), page.url());
      note('and drawn chosen', (await stagePick.inputValue()) === 'playoff');
      const kept = page.locator('form:has(select[name="by"]) input[name="stage"]');
      note(
        'the other picker keeps it',
        (await kept.count()) === 1 && (await kept.getAttribute('value')) === 'playoff',
      );
    }

    // A player's page and a team's statistics (step 2.304's brief, item 4): the same picker,
    // reached from the marked game's own page, with scripts off.
    const stagePage = async (what, address, id) => {
      at = `the stage picker on ${what}`;
      await page.goto(address);
      const pick = page.locator(`select#${id}`);
      note(`${what} offers the stage`, (await pick.count()) === 1, address);
      if ((await pick.count()) !== 1) return;
      note(`${what} starts on the regular season`, (await pick.inputValue()) === 'regular');
      const words = await pick.locator('option').allTextContents();
      note(`${what} says it in words`, words.join('|') === 'Regular season|Playoffs|All');
      const regular = await page.locator('main').innerText();
      await pick.selectOption('playoff');
      await tap(page.locator(`form:has(select#${id}) button[type="submit"]`));
      note(`${what} keeps the choice in the address`, /[?&]stage=playoff\b/.test(page.url()));
      note(
        `${what} draws it chosen`,
        (await page.locator(`select#${id}`).inputValue()) === 'playoff',
      );
      const playoffs = await page.locator('main').innerText();
      note(`${what} shows other numbers for the playoffs`, playoffs !== regular);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      note(`${what} is no wider than the phone`, wide <= screen.width, String(wide));
    };
    // Who played in the marked round: the statistics page's playoff rows link them.
    await page.goto(`${origin}/north-valley/stats?stage=playoff`);
    const playerHref = await page
      .locator('main a[href*="/north-valley/players/"]')
      .first()
      .getAttribute('href');
    const teamHref = await page
      .locator('main a[href*="/north-valley/teams/"]')
      .first()
      .getAttribute('href');
    note(
      'the playoff statistics link a player and a team',
      playerHref !== null && teamHref !== null,
    );
    if (playerHref !== null)
      await stagePage("a player's page", new URL(playerHref, origin).href, 'player-stage');
    if (teamHref !== null)
      await stagePage("a team's statistics", new URL(teamHref, origin).href, 'team-stage');

    at = 'taking the mark off with scripts on';
    const live = await browser.newContext({ viewport: screen });
    await live.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const lively = await live.newPage();
    lively.setDefaultTimeout(dev ? 120_000 : 60_000);
    await lively.goto(schedule);
    const again = lively.locator(`[data-playoffs="${roundId}"]`);
    await again.locator('input[name="reason"]').fill('Marked by mistake.');
    await again.locator('button[type="submit"]').click();
    await again.getByText('is back in the regular season').waitFor();
    note('said at the round: back in the regular season', true);
    const wide = await lively.evaluate(() => document.documentElement.scrollWidth);
    note('nothing is wider than the phone', wide <= screen.width, String(wide));
    const box = await again.boundingBox();
    note('the switch fits at 390', box !== null && box.x >= 0 && box.x + box.width <= screen.width);
    await lively.goto(`${origin}/north-valley/games/${gameId}`);
    note(
      'the game no longer says "Playoffs"',
      (await lively.locator('[data-stage="playoff"]').count()) === 0,
    );
  } catch (error) {
    failures.push(`${at}: ${whatWentWrong(error)}`);
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`playoffs: ${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`playoffs: ${checked.length} checks passed.`);
