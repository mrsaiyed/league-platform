// Step 2.360: travel on the generate screen (P7 §4.1 "Travel", §4.2; design §8, picture
// `schedule-travel-390.png`), in a real browser at 390 wide on the made-up database with the
// demo-shaped league (APP_ENV=test, LOCAL_DATA=made-up-database, LOCAL_DEMO_LEAGUE=on). On
// the league's draft next season, 2026–27 (S-442), with no games, Monday to Thursday school
// nights (the seed's made-up setting) and every school at its own gym. Nothing leaves this
// computer.
//
// 1. The districts are redrawn by distance (4, even, Use these districts): picture 5's
//    District 3 (named District 2 by the redrawing) is the group of Amberwick, Cobaltine, Fernquill, Pebblewick, Rushfennel and
//    Umberfell.
// 2. The Travel card: "Share long trips fairly" and "Offer a gym in between" on, the school
//    nights "Mon–Thu" with their link to League settings → Season.
// 3. Generate (each pair once, Tuesdays and Fridays, 6 PM, every gym): each school of the
//    district has its miles and a rough time; "All 3 long trips are on Fridays."
// 4. "A gym in between?": Pebblewick Charter v Rushfennel STEM at Umberfell Prep Gym; Play it
//    there moves that game, and only it, in the draft; the grid shows it at Umberfell Prep Gym.
// Pictures at 390, 768, 1024 and 1440 (schedule-travel-*.png) in TRAVEL_PICTURES, else
// test-results/. Builds the app first unless given --no-build.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { demoLeague } from '../../packages/database/src/seed/demo-league-data.ts';
import {
  answerNameScreen,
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
const step = async (name, run) => {
  if (failures.length > 0) return;
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${whatWentWrong(error)}`);
  }
};

const { slug } = demoLeague;
const draft = demoLeague.draftSeason.slug;
const divisionsAt = `/${slug}/admin/season/divisions?season=${draft}`;
const scheduleAt = `/${slug}/admin/schedule?season=${draft}`;
const districtThree = [
  'Amberwick Collegiate',
  'Cobaltine Academy',
  'Fernquill Collegiate',
  'Pebblewick Charter',
  'Rushfennel STEM',
  'Umberfell Prep',
];
const pictures = process.env.TRAVEL_PICTURES ?? 'test-results';
mkdirSync(pictures, { recursive: true });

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
    LOCAL_DATA: 'made-up-database',
    LOCAL_DEMO_LEAGUE: 'on',
    PUBLIC_BASE_URL: origin,
  });
  await step('starting the server on the made-up database and the browser', async () => {
    await waitFor(`${origin}/`, server, [{ address: `/${slug}/standings` }]);
    browser = await launch();
  });
}

const sideways = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

if (browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);

  await step("the league's owner signs in", async () => {
    await page.goto(`${origin}/signin/made-up-people`);
    const person = page.locator(`li[data-made-up-person="${demoLeague.owner.email}"]`);
    await Promise.all([
      page.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
      person.getByRole('button').first().click(),
    ]);
    if (new URL(page.url()).pathname === '/signup/password') {
      await page.getByLabel('Password').fill('a made-up chosen password');
      await Promise.all([
        page.waitForURL((url) => url.pathname !== '/signup/password'),
        page.getByRole('button', { name: 'Save and sign in' }).click(),
      ]);
      await answerNameScreen(page, 'Lark', 'Owner');
    }
  });

  let district = '';
  await step('the districts are redrawn by distance', async () => {
    await page.goto(origin + divisionsAt);
    await page.locator('[data-suggest-open]').click();
    await page.locator('[data-suggest-count]').fill('4');
    await page.locator('form.admin-suggest-ask input[name=even][type=checkbox]').check();
    await page.locator('[data-suggest-make]').click();
    await page.locator('[data-suggested-group]').first().waitFor();
    const groups = await page.locator('[data-suggested-group]').evaluateAll((all) =>
      all.map((g) => ({
        name: g.getAttribute('data-suggested-group'),
        teams: [...g.querySelectorAll('[data-suggested-team]')]
          .map((li) => li.getAttribute('data-suggested-team'))
          .sort(),
      })),
    );
    const west = groups.find((g) => g.teams.includes('Rushfennel STEM'));
    district = west?.name ?? '';
    note(
      "picture 5's six schools are one district",
      JSON.stringify(west?.teams) === JSON.stringify(districtThree),
      JSON.stringify(west),
    );
    // The suggestion names it as the redrawing goes (District 2 today); picture 5 calls it
    // District 3. What counts is that these six are one district.
    note("it is a district by the league's word", /^District \d$/u.test(district), district);
    await Promise.all([
      page.waitForURL((url) => url.searchParams.has('used')),
      page.getByRole('button', { name: 'Use these districts' }).click(),
    ]);
    await page.locator('[data-suggestion-used]').waitFor();
  });

  await step('the Travel card offers both switches and the school nights', async () => {
    await page.goto(origin + scheduleAt);
    const details = page.locator('[data-generate-form]');
    note(
      'the generator is drawn',
      (await details.count()) === 1,
      (await page.locator('body').innerText()).split('Generate a schedule')[1]?.slice(0, 300) ??
        'no generator',
    );
    if (!(await details.evaluate((d) => d.open))) await details.locator('summary').first().click();
    const card = details.locator('[data-travel-card]');
    note('the Travel card is drawn', (await card.count()) === 1);
    await card.waitFor();
    note(
      'share long trips fairly is on',
      await card.locator('[data-travel-switch=share]').isChecked(),
    );
    note(
      'offer a gym in between is on',
      await card.locator('[data-travel-switch=gym]').isChecked(),
    );
    const nights = card.locator('[data-travel-school-nights]');
    note('the school nights say Mon–Thu', (await nights.innerText()).includes('Mon–Thu'));
    const href = (await nights.getAttribute('href')) ?? '';
    note(
      'they link to League settings → Season',
      href.includes('/admin/season') && href.includes('school-nights'),
      href,
    );
  });

  await step('generating the season weighs travel', async () => {
    const form = page.locator('[data-generate-form] form');
    await form.locator('#generate-first-date').fill('2027-01-05');
    await form.locator('#generate-last-date').fill('2027-02-26');
    for (const day of ['0', '1', '3', '4', '6']) {
      await form.locator(`input[name=playingDay][value="${day}"]`).uncheck();
    }
    await form.locator('input[name=playingDay][value="2"]').check();
    await form.locator('input[name=playingDay][value="5"]').check();
    await form.locator('#generate-times').fill('6:00 PM');
    await form.locator('input[name=timesEachPair]').fill('1');
    await form.locator('input[name=rule][value=keepGamesWithinDivision]').check();
    await form.locator('[data-generate-submit]').click();
    await page.locator('[data-generation=done] [data-travel-result]').waitFor();
  });

  let offerGame = '';
  await step("each school's travel, and where the long trips fell", async () => {
    const group = page
      .locator('[data-travel-group]')
      .filter({ has: page.locator('h4', { hasText: district }) });
    note('the district has its travel card', (await group.count()) === 1);
    const rows = await group.locator('[data-travel-team]').evaluateAll((all) =>
      all.map((row) => ({
        name: row.querySelector('th')?.childNodes[0]?.textContent ?? '',
        miles: Number(row.querySelector('[data-travel-miles]')?.getAttribute('data-travel-miles')),
        hours: row.querySelector('[data-travel-hours]')?.textContent ?? '',
      })),
    );
    note(
      'six schools, each with its miles and a rough time',
      rows.length === 6 &&
        JSON.stringify(rows.map((r) => r.name).sort()) === JSON.stringify(districtThree) &&
        rows.every((r) => r.miles > 0 && /^about .+ (min|h)$/u.test(r.hours)),
      JSON.stringify(rows),
    );
    const line = (await group.locator('[data-travel-long-line]').innerText()).trim();
    note('"All 3 long trips are on Fridays."', line === 'All 3 long trips are on Fridays.', line);
    const offer = page
      .locator('[data-gym-offer]')
      .filter({ hasText: 'Pebblewick Charter v Rushfennel STEM' })
      .or(
        page
          .locator('[data-gym-offer]')
          .filter({ hasText: 'Rushfennel STEM v Pebblewick Charter' }),
      );
    note('a gym in between is offered for Pebblewick v Rushfennel', (await offer.count()) === 1);
    const text = await offer.innerText();
    note('it is Umberfell Prep Gym', text.includes('Umberfell Prep Gym is about'), text);
    // The split (S-445, round 2): the long trip's team, from and to, and the other's drive.
    note(
      'the card says the split',
      /(Pebblewick Charter's drive goes from about 35 to about 15 miles; Rushfennel STEM drives about 25 miles\.|Rushfennel STEM's drive goes from about 35 to about 25 miles; Pebblewick Charter drives about 15 miles\.)/u.test(
        text,
      ),
      text,
    );
    // At most five open, the biggest drop first; the rest under "Show N more".
    const shown = await page.locator('[data-gym-offer]').count();
    const more = page.locator('[data-gym-offers-more]');
    note(
      'at most five offers open, the rest under "Show N more"',
      shown <= 5 ? (await more.count()) === 0 : (await more.count()) === 1,
      String(shown),
    );
    offerGame = (await offer.getAttribute('data-gym-offer')) ?? '';
    note(
      'one card list holds every school',
      (await page.locator('[data-travel-result] .travel-table').count()) === 1,
    );
    note('390: nothing is wider than the screen', !(await sideways(page)));
    await page.locator('[data-travel-result]').screenshot({
      path: path.join(pictures, 'schedule-travel-390.png'),
    });
  });

  await step('Play it there moves that one game, and the grid shows it there', async () => {
    const before = await page
      .locator('[data-game]')
      .evaluateAll((all) => all.map((g) => [g.getAttribute('data-game'), g.textContent]));
    await page.locator(`[data-gym-offer="${offerGame}"] [data-play-there]`).click();
    // Drawn again in the answer to the post: the offer goes once the game is there.
    await page.locator(`[data-gym-offer="${offerGame}"]`).waitFor({ state: 'detached' });
    const moved = page.locator(`[data-game="${offerGame}"]`);
    await moved.waitFor();
    note(
      'the game is at Umberfell Prep Gym in the grid',
      (await moved.innerText()).includes('Umberfell Prep Gym'),
    );
    const after = await page
      .locator('[data-game]')
      .evaluateAll((all) => all.map((g) => [g.getAttribute('data-game'), g.textContent]));
    const changed = after.filter(([id, text]) => before.find(([was]) => was === id)?.[1] !== text);
    note(
      'no other game moved',
      before.length === after.length && changed.every(([id]) => id === offerGame),
      JSON.stringify(changed.map(([id]) => id)),
    );
    note(
      'the offer is gone',
      (await page.locator(`[data-gym-offer="${offerGame}"]`).count()) === 0,
    );
  });

  for (const width of [768, 1024, 1440]) {
    await step(`the picture at ${width}`, async () => {
      await page.setViewportSize({ width, height: 900 });
      note(`${width}: nothing is wider than the screen`, !(await sideways(page)));
      await page.locator('[data-travel-result]').screenshot({
        path: path.join(pictures, `schedule-travel-${width}.png`),
      });
    });
  }
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Schedule travel browser test failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Schedule travel browser test passed: ${checked.length} checks in a real browser.`);
