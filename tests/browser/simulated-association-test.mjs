// Step 2.294: the practice site started with a made-up association, in a real browser. The
// server starts on the made-up database with LOCAL_SIMULATED_ASSOCIATION at a small size (2
// leagues of 8 schools in 2 districts, one round: the 'on' size is timed by
// simulate-association.test.ts). "Be Association Owner" is on the made-up people page; signed
// in as them, the account page lists each league of the association once, with its admin
// link; the basketball league's Teams page offers its two programs' seasons. At 390 wide the
// account page does not scroll sideways.
import { planAssociation } from '../../packages/database/src/seed/simulate-association.ts';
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
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${whatWentWrong(error)}`);
  }
};

const size = { schools: 8, leagues: 2, districts: 2, rounds: 1, tracked: 1, seed: 1 };
const plans = planAssociation(size);
const leagues = [...new Map(plans.map((plan) => [plan.slug, plan.name])).entries()];
const owner = plans[0].owner;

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
    LOCAL_SIMULATED_ASSOCIATION: Object.entries(size)
      .map(([name, value]) => `--${name} ${value}`)
      .join(' '),
    PUBLIC_BASE_URL: origin,
  });
  await step('starting the server with the simulated association and the browser', async () => {
    await waitFor(`${origin}/`, server, [{ address: `/${leagues[0][0]}/standings` }]);
    browser = await launch();
  });
}

if (browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await step('"Be Association Owner" signs in and sees the association\'s leagues', async () => {
    await page.goto(`${origin}/signin/made-up-people`);
    const person = page.locator(`li[data-made-up-person="${owner.email}"]`);
    note('the made-up people page lists the association owner once', (await person.count()) === 1);
    note(
      'the association owner is offered as "Be Association Owner"',
      (await person.innerText()).includes('Association Owner'),
      await person.innerText(),
    );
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
      await answerNameScreen(page, 'Association', 'Owner');
    }
    await page.goto(`${origin}/account`);
    const listed = await page.evaluate(() =>
      [...document.querySelectorAll('ul.my-leagues > li')].map((li) => ({
        name: li.querySelector('a')?.textContent?.trim() ?? '',
        admin: li.querySelectorAll('a[data-kind="quiet"]').length,
        text: li.textContent ?? '',
      })),
    );
    for (const [slug, name] of leagues) {
      const found = listed.filter((line) => line.name === name);
      note(
        `the account page lists ${slug} once, as its owner, with its admin link`,
        found.length === 1 && found[0].admin > 0 && /owner/i.test(found[0].text),
        JSON.stringify(found),
      );
    }
    await page.setViewportSize({ width: 390, height: 800 });
    await page.reload();
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    note('at 390 wide the account page does not scroll sideways', !sideways);
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  await step("the basketball league's Teams offers both programs' seasons", async () => {
    const [boys, girls] = plans;
    const answer = await page.goto(
      `${origin}/${boys.slug}/admin/teams?season=${girls.season.slug}`,
    );
    const text = await page.locator('main').innerText();
    note(
      "the girls' season's Teams lists a school of the association",
      answer?.status() === 200 && text.includes(girls.divisions[0].teams[0].name),
      text.slice(0, 300),
    );
    const html = await page.content();
    note(
      'the season choice names both programs’ seasons',
      html.includes(boys.season.slug) && html.includes(girls.season.slug),
    );
  });
  await context.close();
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Simulated association browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `Simulated association browser check passed: ${checked.length} checks in a real browser.`,
);
