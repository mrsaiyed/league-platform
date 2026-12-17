// Step 2.357: Season → Divisions checked for long trips, with the dot picture (design
// divisions-by-place §5 and §7, T-1099), in a real browser on the made-up database with the
// demo-shaped league (APP_ENV=test, LOCAL_DATA=made-up-database, LOCAL_DEMO_LEAGUE=on), whose
// 24 schools sit at the design's invented points (step 2.361). Nothing leaves this computer.
//
// 1. A visitor is refused the page: no picture, no mile figure.
// 2. The league's owner sees District 4 warned: about 75 miles, Vantmesa Collegiate to
//    Rushfennel STEM, a rough time beside the miles, 9 trips past 30 miles.
// 3. The dot picture has 24 dots in four colors, each with two initials, and the page makes
//    no request to any other address.
// 4. At 320, 390, 768 and 1280 wide: nothing wider than the screen; a picture of each when
//    DIVISION_PICTURES names a folder (the 390 one goes beside division-check-390.png).
// Builds the app first unless given --no-build.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { demoLeague } from '../../packages/database/src/seed/demo-league-data.ts';
import {
  accessibilityProblems,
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
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${whatWentWrong(error)}`);
  }
};

const { slug } = demoLeague;
const address = `/${slug}/admin/season/divisions`;
const pictures = process.env.DIVISION_PICTURES;
if (pictures) mkdirSync(pictures, { recursive: true });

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

if (browser) {
  await step('a visitor is refused the divisions check', async () => {
    const visitor = await browser.newContext();
    const page = await visitor.newPage();
    page.setDefaultTimeout(60_000);
    await page.goto(origin + address);
    const html = await page.content();
    note(
      'a visitor is not shown the dot picture or any trip',
      (await page.locator('[data-dot-picture]').count()) === 0 &&
        (await page.locator('[data-division-travel]').count()) === 0 &&
        !/about \d+ miles|Vantmesa Collegiate to/u.test(html),
      new URL(page.url()).pathname,
    );
    await visitor.close();
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  // Every request the page makes, to find any that leaves this server.
  const elsewhere = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin !== origin && url.protocol !== 'data:' && url.protocol !== 'blob:') {
      elsewhere.push(request.url());
    }
  });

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

  await step('District 4 is warned of its long trips', async () => {
    elsewhere.length = 0;
    await page.goto(origin + address);
    await page.locator('[data-dot-picture]').waitFor();
    const four = page.locator('[data-division="District 4"]').first();
    const warning = (await four.locator('[data-travel="warning"]').innerText()).trim();
    note(
      'District 4 says about 75 miles, Vantmesa Collegiate to Rushfennel STEM, with a rough time',
      /^District 4: about 75 miles, (Vantmesa Collegiate to Rushfennel STEM|Rushfennel STEM to Vantmesa Collegiate) \(roughly 2 hours by car\)\./u.test(
        warning,
      ),
      warning,
    );
    note('District 4 has 9 trips past 30 miles', warning.includes('9 trips in this'), warning);
    note(
      'District 4 says its usual trip with a rough time',
      /^Usual trip: about \d+ miles \(roughly [^)]+ by car\)\.$/u.test(
        (await four.locator('[data-travel="usual"]').innerText()).trim(),
      ),
    );
    const said = await page.locator('main').innerText();
    note(
      'the page says once that miles are straight and times rough',
      said.split('Miles are in a straight line; driving is longer.').length === 2 &&
        said.split('Times are rough').length === 2,
    );
  });

  await step('the dot picture: 24 dots in four colors, no outside request', async () => {
    const dots = page.locator('[data-dot-picture] [data-dot]');
    const colors = await dots.evaluateAll((all) =>
      all.map((g) => g.querySelector('circle')?.getAttribute('fill') ?? ''),
    );
    const initials = await dots.evaluateAll((all) =>
      all.map((g) => g.querySelector('text')?.textContent ?? ''),
    );
    note('the picture has 24 dots', colors.length === 24, String(colors.length));
    note('in four colors', new Set(colors).size === 4, [...new Set(colors)].join(' '));
    note(
      'each dot carries two initials',
      initials.length === 24 && initials.every((i) => /^\p{Lu}{2}$/u.test(i)),
      initials.join(' '),
    );
    const label = await page.locator('[data-dot-picture] title').textContent();
    // In the league's own word for a team: the made-up association says "school" (S-444).
    note(
      'the picture says what it shows',
      (label ?? '').includes('24 placed schools'),
      label ?? '',
    );
    note('the picture has a 10-mile bar', (await page.locator('[data-dot-bar]').count()) === 1);
    note(
      'the page makes no request to another address',
      elsewhere.length === 0,
      elsewhere.join(' '),
    );
    const problems = await accessibilityProblems(page);
    note('accessibility: the divisions page', problems.length === 0, problems.join('; '));
  });

  await step('at the four sizes', async () => {
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(origin + address);
      await page.locator('[data-dot-picture]').waitFor();
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      note(`${width}: nothing is wider than the screen`, !sideways);
      if (pictures) {
        await page.screenshot({
          path: path.join(pictures, `division-check-${width}.png`),
          fullPage: true,
        });
      }
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Division check browser test failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Division check browser test passed: ${checked.length} checks in a real browser.`);
