// Step 2.133: League settings → Delete this league on the made-up DATABASE, in a real
// browser, with scripts on. The web app runs on its made-up database with the demo-shaped
// league (APP_ENV=test, LOCAL_DATA=made-up-database, LOCAL_DEMO_LEAGUE=on). Nothing leaves
// this computer; every league and person is made up. Builds the app first unless given
// --no-build.
//
// An admin who is not the owner (Lakeside's: "be this made-up person" lists the demo-shaped
// league's owner and one scorekeeper only, step 2.59) sees no Delete row and is refused the
// page. The owner
// (signed in by "be this made-up person", then choosing a password) types the league's
// name and a wrong password: refused on the same page with no reload, and the league is
// still open to a visitor. Then the right password: the owner lands on their own home,
// told the league was deleted; the league's page then tells the owner it has been deleted
// and tells a visitor it is not found (T-619, T-625).
import { demoLeague } from '../../packages/database/src/seed/demo-league-data.ts';
import { seedLeagues } from '../../packages/database/src/seed/seed-data.ts';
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
const settingsArea = `/${slug}/admin/settings`;
const settings = `${settingsArea}?section=league`;
const deletePage = `${settingsArea}/delete`;
const leaguePage = `/${slug}/standings`;
const chosenPassword = 'a made-up chosen password';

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

/** A browser signed in as the made-up person `email`, by "be this made-up person". */
async function signedInAs(email) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${origin}/signin/made-up-people`);
  const person = page.locator(`li[data-made-up-person="${email}"]`);
  if ((await person.count()) !== 1) {
    throw new Error(`${email} is not listed on "be this made-up person"`);
  }
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
    person.getByRole('button').first().click(),
  ]).catch(async (error) => {
    throw new Error(
      `${whatWentWrong(error)} at ${page.url()}: ${(await page.locator('main').innerText()).slice(0, 300)}`,
    );
  });
  // On the made-up database it signs in by an emailed code, as a sign-up does, and the
  // browser is then on "Choose your password" (be-made-up-person.ts), then the name screen.
  if (new URL(page.url()).pathname === '/signup/password') {
    await page.getByLabel('Password').fill(chosenPassword);
    await Promise.all([
      page.waitForURL((url) => url.pathname !== '/signup/password'),
      page.getByRole('button', { name: 'Save and sign in' }).click(),
    ]);
    await answerNameScreen(page, 'Made-up', 'Signer');
  }
  return { context, page };
}

if (browser) {
  await step(
    'an admin who is not the owner sees no Delete row and is refused the page',
    async () => {
      const lakeside = seedLeagues.find((league) => league.slug === 'lakeside');
      const admin = lakeside?.members.find((member) => member.role === 'admin');
      if (lakeside === undefined || admin === undefined) {
        throw new Error('the seed leagues have no Lakeside admin');
      }
      const itsArea = `/${lakeside.slug}/admin/settings`;
      const itsSettings = `${itsArea}?section=league`;
      const itsDeletePage = `${itsArea}/delete`;
      const { context, page } = await signedInAs(admin.email);
      await page.goto(origin + itsSettings);
      await page.getByRole('heading', { level: 1, name: 'League settings' }).waitFor();
      note(
        'League settings shows the admin no Delete row',
        (await page.locator(`a[href="${itsDeletePage}"]`).count()) === 0 &&
          (await page.locator('a[data-delete-league]').count()) === 0,
      );
      const answer = await page.goto(origin + itsDeletePage);
      note(
        'the Delete page refuses the admin',
        answer?.status() === 403 &&
          (await page.locator('form[data-form="delete-league"]').count()) === 0,
        String(answer?.status()),
      );
      await context.close();
    },
  );

  await step(
    'the owner deletes the league: a wrong password first, then the right one',
    async () => {
      const { context, page } = await signedInAs(demoLeague.owner.email);
      await page.goto(origin + settings);
      const row = page.locator(`main a[data-delete-league][href="${deletePage}"]`);
      note('League settings shows the owner the Delete row', (await row.count()) === 1);
      await Promise.all([page.waitForURL((url) => url.pathname === deletePage), row.click()]);
      await page.getByRole('heading', { level: 1, name: 'Delete this league' }).waitFor();
      const words = await page.locator('main').first().innerText();
      note(
        'the page says hidden at once, back within 30 days, erased after',
        words.includes('hides the league from everyone at once') &&
          words.includes('Write to us within 30 days') &&
          words.includes('After 30 days the league is erased for good'),
        words.slice(0, 300),
      );
      const problems = await accessibilityProblems(page);
      note('accessibility: the Delete page', problems.length === 0, problems.join('; '));
      const form = page.locator('form[data-form="delete-league"]');
      // A mark on this page's own window: a reload would drop it.
      await page.evaluate(() => {
        window.deletePageMark = 'kept';
      });
      await form.locator('input[name="name"]').fill(demoLeague.name);
      await form.locator('input[name="password"]').fill('not the made-up password');
      await form.locator('button[type="submit"]').click();
      const refused = page.locator('[role="alert"][data-delete-problem="wrongPassword"]');
      await refused.waitFor({ timeout: 30_000 });
      note(
        'a wrong password: said on the same page, with no reload',
        new URL(page.url()).pathname === deletePage &&
          (await page.evaluate(() => window.deletePageMark)) === 'kept' &&
          new URL(page.url()).search === '',
        page.url(),
      );
      note(
        'a wrong password: the words say nothing was deleted',
        (await refused.innerText()).includes('nothing was deleted'),
      );
      const visitor = await browser.newContext();
      const visit = await visitor.newPage();
      const stillOpen = await visit.goto(origin + leaguePage);
      note(
        'a wrong password: the league is still open to a visitor',
        stillOpen?.status() === 200,
        String(stillOpen?.status()),
      );

      await form.locator('input[name="name"]').fill(demoLeague.name);
      await form.locator('input[name="password"]').fill(chosenPassword);
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/'),
        form.locator('button[type="submit"]').click(),
      ]);
      const notice = page.locator('[role="status"][data-notice="leagueDeleted"]');
      note(
        'deleted: the owner is on their own home, told so in one line',
        (await notice.count()) === 1 &&
          (await notice.innerText()).includes('The league was deleted'),
        page.url(),
      );
      await page.goto(origin + leaguePage);
      await page.getByRole('heading', { name: 'This league has been deleted' }).waitFor();
      note('the owner is told the league has been deleted', true);
      const gone = await visit.goto(origin + leaguePage);
      const visitorWords = await visit.locator('body').innerText();
      note(
        'a visitor is told it is not found, nothing about a deletion',
        gone?.status() === 404 && !visitorWords.includes('deleted'),
        `${gone?.status()} ${visitorWords.slice(0, 200)}`,
      );
      await visitor.close();
      await context.close();
    },
  );
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Delete league browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Delete league browser check passed: ${checked.length} checks in a real browser.`);
