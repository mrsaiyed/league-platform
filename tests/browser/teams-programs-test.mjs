// Step 2.293: Admin → Teams follows the season chosen at the top (a program's season, in a
// league of several programs), on the made-up database, at 390 wide with no script in the
// page. The seed league's owner signs in as a made-up person; Teams at `?season=` shows
// that season's teams, and its add-team form carries the season it was drawn for; the
// team added lands on its own page, whose way back keeps the season; a season that is not
// the person's (an address naming no season of theirs) says so and shows no form. Two
// programs side by side, and an admin limited to one, are proved on the database ports
// (apps/web/src/server/database-admin-teams-programs.test.ts): the seed has one season.
// Builds the app first unless given --no-build. Nothing leaves this computer.
import {
  accessibilityProblems,
  answerNameScreen,
  answered,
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

const owner = 'owner@lakeside.example.test';
const teamName = `Program Larks ${Date.now().toString(36)}`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

const origin = `http://localhost:${await freePort()}`;
const server = built
  ? startNext(['start', '--port', new URL(origin).port], {
      APP_ENV: 'test',
      PUBLIC_BASE_URL: origin,
      LOCAL_DATA: 'made-up-database',
    })
  : null;

/** Nothing wider than the screen: no sideways scroll at 390. */
async function fitsWidth(page, label) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  note(`nothing is wider than 390 (${label})`, wide <= 390, `${wide}px`);
}

if (server !== null) {
  await step('the server starts', () => waitFor(`${origin}/`, server));
  const browser = await launch();
  const signIn = await browser.newContext();
  await step('the owner signs in as a made-up person', async () => {
    const page = await signIn.newPage();
    await page.goto(`${origin}/signin/made-up-people`);
    const person = page.locator(`li[data-made-up-person="${owner}"]`);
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
      await answerNameScreen(page, 'Made-up', 'Signer');
    }
  });
  // A phone with no script in the page, signed in as the owner.
  const phone = await browser.newContext({
    storageState: await signIn.storageState(),
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  const page = await phone.newPage();

  await step('Teams at ?season= shows that season, its form carrying it', async () => {
    await page.goto(`${origin}/lakeside/admin/teams?season=winter-seed`);
    note('the head says the season', await page.getByText('Teams of Winter Season').isVisible());
    const season = await page.locator('#add-team input[name="season"]').getAttribute('value');
    note("the add-team form carries the season's id", uuid.test(season ?? ''), season ?? 'none');
    note(
      'a league of one program names no program',
      (await page.locator('[data-teams-program]').count()) === 0,
    );
    await fitsWidth(page, 'Teams');
    const problems = await accessibilityProblems(page);
    note('accessibility: Teams at ?season=', problems.length === 0, problems.join('; '));
  });

  await step('a team added there lands on its page, whose way back keeps the season', async () => {
    await page.locator('#add-team input[name="name"]').fill(teamName);
    await Promise.all([
      page.waitForEvent('load'),
      page.locator('#add-team').getByRole('button', { name: 'Add team' }).click(),
    ]);
    await answered(page, `Saved: ${teamName} was added to the season.`);
    const path = new URL(page.url()).pathname;
    note("the team's own page opens", /^\/lakeside\/admin\/teams\/[0-9a-f-]{36}$/.test(path), path);
    const back = await page
      .locator('nav.staff-trail')
      .getByRole('link', { name: 'Teams', exact: true })
      .first()
      .getAttribute('href');
    note(
      "the way back keeps the team's season",
      (back ?? '').endsWith('?season=winter-seed'),
      back ?? 'none',
    );
    await fitsWidth(page, "the team's page");
    await page.goto(`${origin}/lakeside/admin/teams?season=winter-seed`);
    note(
      'the new team is in the list',
      await page.getByRole('link', { name: teamName }).isVisible(),
    );
  });

  await step('a season that is not theirs says so, with no form', async () => {
    await page.goto(`${origin}/lakeside/admin/teams?season=not-a-season-of-theirs`);
    note(
      'it says the season is not theirs',
      await page
        .getByText("You do not manage the teams of this season's program.", { exact: false })
        .isVisible(),
    );
    note('no add-team form', (await page.locator('#add-team').count()) === 0);
    note(
      'no team of another season is listed',
      (await page.locator('[data-team-row]').count()) === 0,
    );
    await fitsWidth(page, 'a season not theirs');
  });

  await browser.close();
  server.child.kill();
}

if (failures.length > 0) {
  console.error(`Teams programs browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Teams programs browser test passed (${checked.length} checks).`);
