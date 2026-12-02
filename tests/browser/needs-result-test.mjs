// Step 2.156: yesterday's game can be found, however old (the using-it audit's H8), in a
// real browser at phone width, against the web app on its made-up stand-in (APP_ENV=test).
// Nothing leaves this computer; every team, game and person is made up. Builds the app
// first unless given --no-build (npm run test:web:browser builds it once in
// web-exit-test.mjs).
//
// Each person starts where they start (the admin's home, signed in as the other browser
// tests sign in) and reaches Games by tapping; no other address is typed, but for the
// public game page and schedule, opened by their addresses as a visitor's link opens them.
//
// - The owner opens Games the morning after: the game played three days ago with no score
//   is the first game under "Needs a result"; two numbers and "Yes" make it final, "Saved"
//   names it on the screen without scrolling, and it is gone from that list. Its page
//   says the day it was played, and its week's heading on the schedule names its games'
//   own days (step 2.261).
// - Step 2.264 (S-221): the game just made final stays in sight, the notice saying it is now
//   under "Earlier games", and is seen there without choosing a round, its link leading to
//   it. Earlier games show at once, newest first; a game from three weeks back is found
//   with its round chosen in the round picker, which stays as a filter.
// - The archived league has 300 past games: Games still opens quickly and small, drawing
//   its newest twenty earlier games, a page at a time ("Older games", "Back to the newest
//   games"), offering its thirty rounds as a filter, one round's ten games when chosen.
// - In the league that scores assigned games only, a scorekeeper sees under "Needs a
//   result" only their one assigned past game, while its admin sees the game under way.
// - Accessibility checks (T-186) and no sideways scrolling at phone width (A-2).
import {
  accessibilityProblems,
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

// The made-up world's games (apps/web/src/server/stand-in-world-seed.ts).
const threeDaysAgo = '01900000-0000-7000-8000-0000b20032dc'; // Badgers at Herons, no score
const threeWeeksAgo = '01900000-0000-7000-8000-0000b20032c8'; // Herons at Falcons, final
const fallRoundOne = 'r-01900000-0000-7000-8000-0000b2000001';
const historyRoundTen = 'r-01900000-0000-7000-8000-0000b600000a';
const liveGame = '01900000-0000-7000-8000-006a00000002'; // Bears at Hawks, under way
// The draft league's game two days ago with no score, assigned to its scorekeeper.
const draftUnscored = '01900000-0000-7000-8000-0000b20003e8'; // Bears at Hawks
const phone = { width: 390, height: 844 };
// The made-up world's clock starts at noon in the league's zone (`--now=<UTC time>` starts
// it elsewhere). In the two hours after the league's midnight, this week's game "finished
// two hours before now" fell on last night and joined last week's round, ending that week
// a day after the game played three days ago (step 2.276); at noon it is always this
// morning's, in this week's round.
const worldNow = worldAtNoon();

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
    LOCAL_NOW: worldNow,
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

async function signedInAs(token, options = {}) {
  const context = await browser.newContext({ viewport: phone, ...options });
  await context.addCookies([{ name: 'srl_session', value: token, url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return { context, page };
}

/** From the admin's home to the games list, by tapping the admin's own "Games". */
async function openGames(page, league) {
  await page.goto(`${origin}/${league}/admin`);
  // On a phone the admin's areas are behind its menu button (step 2.103).
  await openStaffMenu(page);
  await Promise.all([
    page.waitForURL((url) => url.pathname === `/${league}/admin/games`),
    // The admin's own navigation: the account button holds a hidden link to the same place.
    page
      .getByRole('navigation', { name: 'Admin areas' })
      .locator(`a[href="/${league}/admin/games"]`)
      .click(),
  ]);
  await page.getByRole('heading', { level: 1, name: 'Games' }).waitFor();
}

/** A part of the page by its heading: "Needs a result", "Today", "This week", "Earlier games". */
const part = (page, title) =>
  page.locator('section.ui-section').filter({
    has: page.getByRole('heading', { level: 2, name: title, exact: true }),
  });
const idsIn = (locator) =>
  locator.locator('li[id^="game-"]').evaluateAll((items) => items.map((li) => li.id.slice(5)));

/** Whether the element is wholly on the screen, unscrolled, and not covered. */
const seenWhole = (locator) =>
  locator.evaluate((el) => {
    const box = el.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight || box.height === 0) return false;
    const atCentre = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return atCentre !== null && el.contains(atCentre);
  });

async function accessible(page, label) {
  const problems = await accessibilityProblems(page);
  note(`accessibility: ${label}`, problems.length === 0, problems.join('; '));
  const [width, inner] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  note(`no sideways scrolling at phone width: ${label}`, width <= inner, `${width} > ${inner}`);
}

/** Two taps from the top of Games: the way to Earlier games, then the round. */
async function earlierRound(page, key) {
  await page.getByRole('link', { name: 'Earlier games', exact: true }).first().click();
  await Promise.all([
    page.waitForURL((url) => url.searchParams.get('round') === key),
    part(page, 'Earlier games').locator('select[name="round"]').selectOption(key),
  ]);
  await part(page, 'Earlier games').locator('li[id^="game-"]').first().waitFor();
}

if (browser) {
  await step('the owner finds the game from three days ago and makes it final', async () => {
    const { context, page } = await signedInAs('local-owner-token');
    try {
      // The game's own scheduled day, as its page says it while it awaits its score (step
      // 2.261): what its page must still say once the score is typed, at any hour.
      await page.goto(`${origin}/north-valley/games/${threeDaysAgo}`);
      const setFor = /Was set for (\w+, \w+ \d+) at /.exec(await page.locator('main').innerText());
      const playedLong = setFor?.[1] ?? 'no "Was set for" line';
      await openGames(page, 'north-valley');
      const needs = part(page, 'Needs a result');
      const first = needs.locator('li[id^="game-"]').first();
      note(
        '"Needs a result" is the first part of Games',
        (await page.locator('section.ui-section h2').first().textContent()) === 'Needs a result',
      );
      note(
        'the game played three days ago with no score is first under "Needs a result"',
        (await first.getAttribute('id')) === `game-${threeDaysAgo}`,
        String(await first.getAttribute('id')),
      );
      note(
        'it says it is awaiting its result',
        (await first.getByText('Awaiting result').count()) === 1,
      );
      note(
        'the game under way is under "Needs a result" too',
        (await idsIn(needs)).includes(liveGame),
      );
      const all = [
        ...(await idsIn(needs)),
        ...(await idsIn(part(page, 'Today'))),
        ...(await idsIn(part(page, 'This week'))),
        ...(await idsIn(part(page, 'Earlier games'))),
      ];
      note('each game is on the page once', new Set(all).size === all.length, all.join(' '));
      note(
        '"This week" has a heading for each day',
        (await part(page, 'This week').locator('h3').count()) >= 1,
      );
      await accessible(page, 'Games, the morning after');

      await first.getByText('Enter the final score').click();
      await first.getByLabel('Score for Badgers').fill('45');
      await first.getByLabel('Score for Herons').fill('50');
      await first.getByRole('button', { name: 'Save final score' }).click();
      await first.getByRole('button', { name: 'Yes, make it final' }).click();
      const saved = page.getByRole('status').filter({ hasText: 'Saved: Badgers 45, Herons 50' });
      await saved.waitFor();
      const savedWords =
        'Saved: Badgers 45, Herons 50 is final. It is now under Earlier games. See it there';
      note(
        '"Saved" names the game and its score, and says where it went',
        (await saved.textContent()) === savedWords,
        (await saved.textContent()) ?? '',
      );
      note('"Saved" is on the screen without scrolling', await seenWhole(saved));
      note(
        'the game is gone from "Needs a result"',
        !(await idsIn(part(page, 'Needs a result'))).includes(threeDaysAgo),
      );
      note(
        'nothing of the save is in the address',
        new URL(page.url()).search === '' && !page.url().includes('Saved'),
        page.url(),
      );

      // S-221: it is under "Earlier games" at once, no round chosen, final with its score,
      // said once only (at the top), and the notice's link leads to it.
      const earlier = part(page, 'Earlier games');
      const now = earlier.locator(`li[id="game-${threeDaysAgo}"]`);
      note(
        'with no round chosen, the game is under "Earlier games", final, with its score',
        (await now.getByText('Final', { exact: true }).count()) === 1 &&
          (await now.getByText('50').count()) >= 1,
      );
      note(
        'the round picker offers every round, and is left at it',
        (await earlier.locator('select[name="round"]').inputValue()) === '' &&
          (await earlier.locator('h3').first().textContent()) === 'Every round, newest first',
        (await earlier.locator('h3').first().textContent()) ?? '',
      );
      note(
        '"Saved" is said once, not again beside the game',
        (await page.locator('[data-said]').count()) === 1,
      );
      await saved.getByRole('link', { name: 'See it there' }).click();
      await page.waitForURL((url) => url.hash === `#game-${threeDaysAgo}`);
      await page.waitForFunction(
        (id) => {
          const box = document.getElementById(id)?.getBoundingClientRect();
          return box !== undefined && box.top >= 0 && box.top < window.innerHeight;
        },
        `game-${threeDaysAgo}`,
        { timeout: 5000 },
      );
      note('"See it there" leads to the game under "Earlier games"', true);
      // The round, as a filter, still finds it.
      await earlierRound(page, 'r-01900000-0000-7000-8000-0000b2000003');
      note(
        'the game is in its earlier round too',
        (await idsIn(part(page, 'Earlier games'))).includes(threeDaysAgo),
      );
      await page.reload();
      note(
        'a reload says nothing old',
        (await page.getByText('Saved: Badgers 45, Herons 50 is final.').count()) === 0,
      );

      // Step 2.261 (F1, F2): the score was typed today, the game was played three days ago.
      // Its page says the day it was played, and its week's heading on the public schedule
      // names its games' own days, never the round's one day for all.
      await page.goto(`${origin}/north-valley/games/${threeDaysAgo}`);
      const gameText = await page.locator('main').innerText();
      note(
        "the game's page says the day it was played, not the day its score was typed",
        setFor !== null && gameText.includes(`Ended ${playedLong}`),
        gameText.slice(0, 300),
      );
      await page.goto(`${origin}/north-valley/schedule`);
      // Its week (its round, dated a week ago) holds games a week ago and this one, the last.
      const week = page
        .locator('details.ui-group')
        .filter({ has: page.locator(`a[href*="/games/${threeDaysAgo}"]`) });
      const heading = (await week.locator('.ui-group-summary').textContent()) ?? '';
      // "Friday, November 27" is "Fri, Nov 27" in the heading's short form.
      const [weekday, month, day] = playedLong.split(/,? /);
      const lastDay = `${weekday?.slice(0, 3)}, ${month?.slice(0, 3)} ${day}`;
      note(
        "the week's heading names its games' own days, this game's the last",
        new RegExp(`^\\d+ games (on .+ and|from .+ to) ${lastDay}$`).test(heading),
        heading,
      );
      await accessible(page, 'the schedule, a week of games on two days or more');
    } finally {
      await context.close();
    }
  });

  await step('a game from three weeks back is found with its round as a filter', async () => {
    const { context, page } = await signedInAs('local-owner-token');
    try {
      await openGames(page, 'north-valley');
      const earlier = part(page, 'Earlier games');
      note(
        'before a round is chosen, "Earlier games" shows its games at once',
        (await earlier.locator('li[id^="game-"]').count()) > 0,
      );
      await earlierRound(page, fallRoundOne);
      note(
        'the round shows the game from three weeks back',
        (await idsIn(earlier)).includes(threeWeeksAgo),
        (await idsIn(earlier)).join(' '),
      );
      note(
        'the round is named, with its season, as the picker offers it',
        /^Round 1, Fall 2026, /.test((await earlier.locator('h3').first().textContent()) ?? ''),
        (await earlier.locator('h3').first().textContent()) ?? '',
      );
      note(
        'its result can be put right from here',
        (await earlier
          .locator(`li[id="game-${threeWeeksAgo}"]`)
          .getByText('Correct this result')
          .count()) >= 1,
      );
      await accessible(page, 'an earlier round');
    } finally {
      await context.close();
    }
  });

  await step('a league with 300 past games still opens quickly, a page at a time', async () => {
    const { context, page } = await signedInAs('local-owner-token');
    try {
      await page.goto(`${origin}/old-meadow/admin`);
      const started = Date.now();
      // On a phone the admin's areas are behind its menu button (step 2.103).
      await openStaffMenu(page);
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/old-meadow/admin/games'),
        page
          .getByRole('navigation', { name: 'Admin areas' })
          .locator('a[href="/old-meadow/admin/games"]')
          .click(),
      ]);
      await page.getByRole('heading', { level: 1, name: 'Games' }).waitFor();
      const took = Date.now() - started;
      const size = await page.evaluate(() => document.documentElement.outerHTML.length);
      note('Games opens within 5 seconds', took < 5000, `${took} ms`);
      const firstPage = await idsIn(part(page, 'Earlier games'));
      note(
        'the newest twenty earlier games are drawn at once, no round chosen',
        firstPage.length === 20,
        String(firstPage.length),
      );
      console.log(`300 past games, first page: ${size} characters`);
      // Measured 179,763 characters (step 2.297: the admin's frame carried once, not again
      // in the refusal screen Next.js draws into every page): the ceiling is about 5% above.
      note('the page is small (under 189 KB)', size < 189_000, `${size} characters`);
      const options = await part(page, 'Earlier games')
        .locator('select[name="round"]')
        .locator('option')
        .allTextContents();
      note(
        'the picker offers every round, then the thirty rounds, ten games each',
        options.length === 31 &&
          options[0] === 'Every round' &&
          options.slice(1).every((o) => o.endsWith('(10)')),
        `${options.length}: ${options.slice(0, 3).join(' | ')}`,
      );
      // A page at a time: older games, then back to the newest.
      note(
        'the first page offers no way back, only "Older games"',
        (await page.locator('[data-earlier-newest]').count()) === 0 &&
          (await page.locator('[data-earlier-older]').count()) === 1,
      );
      await Promise.all([
        page.waitForURL((url) => url.searchParams.get('before') === firstPage.at(-1)),
        page.getByRole('link', { name: 'Older games', exact: true }).click(),
      ]);
      const secondPage = await idsIn(part(page, 'Earlier games'));
      note(
        'the next page holds the next twenty, none of the first',
        secondPage.length === 20 && secondPage.every((id) => !firstPage.includes(id)),
        secondPage.join(' '),
      );
      const ordered = [...firstPage, ...secondPage];
      note(
        'page after page, newest first',
        ordered.every((id, i) => i === 0 || id < (ordered[i - 1] ?? '')),
        ordered.join(' '),
      );
      await Promise.all([
        page.waitForURL((url) => url.search === ''),
        page.getByRole('link', { name: 'Back to the newest games', exact: true }).click(),
      ]);
      note(
        '"Back to the newest games" shows the first page again',
        (await idsIn(part(page, 'Earlier games'))).join(' ') === firstPage.join(' '),
      );
      await earlierRound(page, historyRoundTen);
      const shown = await idsIn(part(page, 'Earlier games'));
      const after = await page.evaluate(() => document.documentElement.outerHTML.length);
      note(
        'with a round chosen, its ten games are drawn',
        shown.length === 10,
        String(shown.length),
      );
      note(
        'a round of ten has no other page',
        (await page.locator('[data-earlier-paging]').count()) === 0,
      );
      console.log(`300 past games, one round shown: ${after} characters`);
      note(
        // Measured 127,548 characters (step 2.297); the ceiling is about 5% above.
        'with a round shown the page is still small (under 134 KB)',
        after < 134_000,
        `${after}`,
      );
      await accessible(page, '300 past games');
    } finally {
      await context.close();
    }
  });

  await step('a scorekeeper sees only the games they may score', async () => {
    // The draft league scores assigned games only; its scorekeeper is given game 4 (in two
    // days) and the game two days ago nobody scored, and its admin the game under way.
    const keeper = await signedInAs('local-scorekeeper-token');
    try {
      const { page } = keeper;
      await page.goto(`${origin}/quiet-pines/admin`);
      await page.getByRole('heading', { level: 1, name: 'Your games' }).waitFor();
      // "Fill in stats" leads to the game's own box score grid in Games (S-222); the list of
      // games is a step back from there.
      await Promise.all([
        page.waitForURL((url) => url.pathname.startsWith('/quiet-pines/admin/games/')),
        page.getByRole('link', { name: 'Fill in stats', exact: true }).first().click(),
      ]);
      await page.goto(`${origin}/quiet-pines/admin/games`);
      await page.getByRole('heading', { level: 1, name: 'Games' }).waitFor();
      const theirs = await idsIn(part(page, 'Needs a result'));
      note(
        'the scorekeeper\'s "Needs a result" is their one assigned past game, and no other',
        theirs.length === 1 && theirs[0] === draftUnscored,
        theirs.join(' '),
      );
      // None of their games is in an earlier round: said of their games, not the league's.
      const earlierText = await part(page, 'Earlier games').innerText();
      note(
        'their empty "Earlier games" speaks only of the games they score',
        earlierText.includes('There are no earlier games you score yet.') &&
          !earlierText.includes('There are no earlier games yet.'),
        earlierText.slice(0, 200),
      );
      await accessible(page, "a scorekeeper's Games");
    } finally {
      await keeper.context.close();
    }
    const admin = await signedInAs('local-admin-token');
    try {
      await openGames(admin.page, 'quiet-pines');
      note(
        'the admin of the same league sees the game under way there',
        (await idsIn(part(admin.page, 'Needs a result'))).includes(liveGame),
      );
    } finally {
      await admin.context.close();
    }
  });

  // Step 2.264, fix 1 (T-833): with scripts off the browser follows the save's address, so
  // it must land on the "Saved" line itself (at the top), not on the game's card further
  // down under "Earlier games". The draft league's unscored game, after the scorekeeper's
  // step above has seen it under "Needs a result".
  await step('with scripts off, "Saved" is on the screen after a final score', async () => {
    const { context, page } = await signedInAs('local-admin-token', { javaScriptEnabled: false });
    try {
      await page.goto(`${origin}/quiet-pines/admin/games`);
      const card = part(page, 'Needs a result').locator(`li[id="game-${draftUnscored}"]`);
      await card.getByText('Enter the final score').click();
      await card.getByLabel('Score for Hawks').fill('61');
      await card.getByLabel('Score for Bears').fill('57');
      await card.getByRole('button', { name: 'Save final score' }).click();
      await page.getByRole('button', { name: 'Yes, make it final' }).click();
      const saved = page.getByRole('status').filter({ hasText: 'Saved: Bears 57, Hawks 61' });
      await saved.waitFor();
      note(
        'with scripts off, the save lands on the "Saved" line\'s own place',
        new URL(page.url()).hash === '#saved',
        page.url(),
      );
      note(
        'with scripts off, "Saved" says where the game went',
        (await saved.textContent())?.endsWith('It is now under Earlier games. See it there') ===
          true,
        (await saved.textContent()) ?? '',
      );
      const box = await saved.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return `top ${Math.round(r.top)}, scrollY ${Math.round(window.scrollY)}`;
      });
      note(
        'with scripts off, "Saved" is on the screen without scrolling',
        await seenWhole(saved),
        box,
      );
      note(
        'with scripts off, the line keeps its link to the game',
        (await saved.getByRole('link', { name: 'See it there' }).getAttribute('href')) ===
          `#game-${draftUnscored}`,
      );
      note(
        'with scripts off, the game is under "Earlier games"',
        (await idsIn(part(page, 'Earlier games'))).includes(draftUnscored),
      );
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Needs-a-result browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Needs-a-result browser test passed (${checked.length} checks).`);
