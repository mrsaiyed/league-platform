// Step 2.56, last part: the coin flip (S-89). At 390 wide, by taps from the admin's own
// menu, the owner adds two teams in Admin → Teams (they have played nobody, so they are
// level after every tiebreaker), finds them named on Admin → Standings and stats, records the
// order a flip at the table gave them with a note, sees the public table say a coin flip
// put them in that order, lets the server flip for them, and takes the flip off with a
// reason, after which they share a place again. Step 2.222: the public note says the day the
// flip was recorded, in the league's own time zone; recorded again, a later result (a game
// awarded to the team the flip put second) separates them, and the note and the flip's order
// are gone. Found by their own marks (`data-level-set`, `data-flip-form`, `data-remove-flip`,
// `data-form=award-game`); `--no-build` uses the build already there.
import {
  buildNext,
  freePort,
  launch,
  openStaffMenu,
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
    failures.push(`${name}: ${String(error?.message ?? error).split('\n')[0]}`);
  }
};

const phone = { width: 390, height: 844 };
const area = '/north-valley/admin/standings';
const flipNote = 'Flipped by the referee before the final';
const made = ['Coin Herons', 'Coin Owls'];
/** North Valley's own time zone (the made-up world's adult leagues). */
const leagueTimeZone = 'America/Chicago';
/** What the public note says of a flip, dated or not. */
const flipWords = /decided by a coin flip|A coin flip puts/;

/** "Nov 30, 2026": a moment's day in the league's own time zone, as the note says it. */
const dayOf = (moment) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: leagueTimeZone,
  }).format(moment);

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
    LOCAL_NOW: worldAtNoon(),
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

/** The public table's team names in their order, read in a fresh signed-out page. */
async function publicOrder() {
  const context = await browser.newContext({ viewport: phone });
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/north-valley/standings`);
    await page.locator('main table').first().waitFor();
    return (await page.locator('main table tbody tr').allTextContents()).map((row) => row.trim());
  } finally {
    await context.close();
  }
}

/** The public table's text, read in a fresh signed-out page. */
async function publicTable() {
  const context = await browser.newContext({ viewport: phone });
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/north-valley/standings`);
    await page.locator('main').waitFor();
    return (await page.locator('main').textContent()) ?? '';
  } finally {
    await context.close();
  }
}

if (browser) {
  await step('a coin flip recorded, drawn and taken off', async () => {
    const context = await browser.newContext({ viewport: phone });
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    try {
      const openFromMenu = async (address, heading) => {
        await page.goto(`${origin}/north-valley/admin`);
        await openStaffMenu(page);
        await Promise.all([
          page.waitForURL((url) => url.pathname === address),
          page
            .getByRole('navigation', { name: 'Admin areas' })
            .locator(`a[href="${address}"]`)
            .click(),
        ]);
        await page.getByRole('heading', { level: 1, name: heading }).waitFor();
      };
      // The made-up world's tables have no teams level after every tiebreaker, so the test
      // makes two: new teams that have played nobody share a place.
      for (const name of made) {
        // Adding a team opens its own page: back to the list, through the menu, each time.
        await openFromMenu('/north-valley/admin/teams', 'Teams');
        const create = page.locator('form[data-form=create-team]');
        await create.locator('input[name=name]').fill(name);
        await Promise.all([
          page.waitForLoadState('load'),
          create.getByRole('button', { name: 'Add team' }).click(),
        ]);
        await page.getByText(name).first().waitFor();
      }
      await openFromMenu(area, 'Standings and stats');
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      note('the screen is no wider than the phone', wide <= phone.width, String(wide));

      const set = page.locator(`[data-level-set*="${made[0]}"]`);
      await set.waitFor();
      const names = ((await set.getAttribute('data-level-set')) ?? '').split(',');
      note(
        'the two new teams are named as level after every tiebreaker',
        made.every((name) => names.includes(name)),
        names.join(', '),
      );
      note('they share a place: no flip yet', (await set.getAttribute('data-flipped')) === 'no');
      note('the public table has no coin flip yet', !flipWords.test(await publicTable()));

      // The flip at the table put the last team first and moved the others down one.
      const order = [names[names.length - 1], ...names.slice(0, -1)];
      /** Records that order by hand; gives the days it may have been recorded on. */
      const recordByHand = async () => {
        const before = dayOf(new Date());
        const byHand = set.locator('[data-flip-form=by-hand] form[data-form=record-coin-flip]');
        for (const [i, name] of order.entries()) {
          await byHand.locator(`select[name=place${i + 1}]`).selectOption({ label: name });
        }
        await byHand.getByLabel('Note (optional)').fill(flipNote);
        await byHand.getByRole('button', { name: 'Save this order' }).click();
        await page.getByText(/^Saved: a coin flip for /).waitFor();
        return [before, dayOf(new Date())];
      };
      const days = await recordByHand();
      note('recorded: marked as flipped', (await set.getAttribute('data-flipped')) === 'yes');
      note(
        'recorded: the new order and the note are shown',
        ((await set.locator('h3').textContent()) ?? '').startsWith(order[0]) &&
          ((await set.textContent()) ?? '').includes(flipNote),
      );
      const flipped = await publicTable();
      // Two teams: "Owls is ahead of Herons, decided by a coin flip recorded on Nov 30, 2026."
      // Three or more: "In this order, decided by a coin flip recorded on Nov 30, 2026: …".
      const said = /decided by a coin flip recorded on ([A-Z][a-z]{2} \d{1,2}, \d{4})/.exec(
        flipped,
      );
      note(
        'the public table says a coin flip put them in this order, and the day it was recorded',
        said !== null && days.includes(said[1]) && order.every((name) => flipped.includes(name)),
        `${said?.[1] ?? 'no date'} (expected ${days.join(' or ')}): ${flipped.slice(
          Math.max(0, flipped.indexOf(order[0]) - 40),
          flipped.indexOf(order[0]) + 300,
        )}`,
      );
      const placed = await publicOrder();
      const indexOf = (team) => placed.findIndex((row) => row.includes(team));
      note(
        'the public table puts them in the flip’s order',
        order.every((team, i) => i === 0 || indexOf(order[i - 1]) < indexOf(team)),
        placed.join(' | '),
      );

      // "Flip for us": drawn on the server, said as such.
      await set
        .locator('[data-flip-form=drawn]')
        .getByRole('button', { name: 'Flip for us' })
        .click();
      await set.locator('[data-flip-made=drawn]').waitFor();
      note('flip for us: drawn by the server', true);

      // Taken off, with a reason, after the tick.
      const remove = set.locator('[data-remove-flip] form');
      await remove.getByLabel('Why it comes off').fill('Flipped in error');
      await remove.getByLabel('Yes, take this coin flip off').check();
      await remove.getByRole('button', { name: 'Take the coin flip off' }).click();
      await page.getByText(/^Taken off: the coin flip for /).waitFor();
      note(
        'taken off: they share a place again',
        (await set.getAttribute('data-flipped')) === 'no',
      );
      note('the public table has no coin flip again', !flipWords.test(await publicTable()));

      // Recorded again; then a later result separates them against the flip's order: a game
      // awarded to the team the flip put second. The flip stays recorded and orders nobody.
      await recordByHand();
      note('recorded again: the note is back', flipWords.test(await publicTable()));
      const [ahead, behind] = order;
      const award = page.locator('form[data-form=award-game]');
      await award.locator('select[name=winner]').selectOption({ label: behind });
      await award.locator('select[name=loser]').selectOption({ label: ahead });
      await award.getByLabel('Reason').fill('Coin Herons and Coin Owls settled it on the court');
      await award.getByRole('button', { name: 'Award the game' }).click();
      await page
        .locator('.admin-adjustment', { hasText: 'settled it on the court' })
        .first()
        .waitFor();
      const separated = await publicTable();
      note(
        'a later result: the public table no longer says a coin flip',
        !flipWords.test(separated),
        separated.slice(
          Math.max(0, separated.indexOf(behind) - 40),
          separated.indexOf(behind) + 300,
        ),
      );
      const after = await publicOrder();
      const placeOf = (team) => after.findIndex((row) => row.includes(team));
      note(
        'a later result: the result orders them, not the flip',
        placeOf(behind) >= 0 && placeOf(behind) < placeOf(ahead),
        after.join(' | '),
      );
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Coin flip browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Coin flip browser test passed (${checked.length} checks).`);
