// Step 2.133 part 2: "Delete my account" on the account page, on the made-up DATABASE, in a
// real browser, WITH SCRIPTS ON. The web app runs on its made-up database with the
// demo-shaped league (APP_ENV=test, LOCAL_DATA=made-up-database, LOCAL_DEMO_LEAGUE=on).
// Nothing leaves this computer; every league and person is made up. Builds the app first
// unless given --no-build.
//
// The demo-shaped league's owner (signed in by "be this made-up person", then choosing a
// password) asks to delete their account: refused on the same page with no reload, the
// league named, "hand it over or delete it first" (O-11). They delete the league, then ask
// again: before confirming, the page names the league whose 30 days the erasure ends
// (S-150), with no reload. A wrong password is refused on the same page and nothing is
// erased; the right one lands on the front page, signed out and told so, and the account
// page then asks them to sign in.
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
const settingsArea = `/${slug}/admin/settings`;
const settings = `${settingsArea}?section=league`;
const deletePage = `${settingsArea}/delete`;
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

const accountPage = '/account';

/** The pointer off the button just pressed, its hover's change of colour run out. */
async function atRest(page) {
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => document.getAnimations().length === 0, null, {
    timeout: 10_000,
  });
}

if (browser) {
  await step('the owner is refused, then deletes the league, then the account', async () => {
    const { context, page } = await signedInAs(demoLeague.owner.email);
    await page.goto(origin + accountPage);
    await page.getByRole('heading', { level: 2, name: 'Delete my account' }).waitFor();
    // A mark on this page's own window: a reload would drop it.
    await page.evaluate(() => {
      window.accountPageMark = 'kept';
    });
    const kept = async () =>
      new URL(page.url()).pathname === accountPage &&
      (await page.evaluate(() => window.accountPageMark)) === 'kept';
    await page.locator('form[data-delete-account-ask] button[type="submit"]').click();
    const refused = page.locator('[role="alert"][data-delete-account-refused]');
    await refused.waitFor({ timeout: 30_000 });
    const refusal = await refused.innerText();
    note(
      'owning a league: refused on the same page with no reload, the league named',
      (await kept()) &&
        refusal.includes(demoLeague.name) &&
        refusal.includes('Hand it over or delete it first'),
      refusal.slice(0, 300),
    );
    note(
      'owning a league: no password is asked',
      (await page.locator('form[data-delete-account-confirm]').count()) === 0,
    );
    await atRest(page);
    const problems = await accessibilityProblems(page);
    note('accessibility: the refusal', problems.length === 0, problems.join('; '));

    // The owner deletes the league, as League settings → Delete this league does.
    await page.goto(origin + deletePage);
    const form = page.locator('form[data-form="delete-league"]');
    await form.locator('input[name="name"]').fill(demoLeague.name);
    await form.locator('input[name="password"]').fill(chosenPassword);
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/'),
      form.locator('button[type="submit"]').click(),
    ]);

    await page.goto(origin + accountPage);
    await page.getByRole('heading', { level: 2, name: 'Delete my account' }).waitFor();
    await page.evaluate(() => {
      window.accountPageMark = 'kept';
    });
    await page.locator('form[data-delete-account-ask] button[type="submit"]').click();
    const warning = page.locator('[data-delete-account-ends-restore]');
    await warning.waitFor({ timeout: 30_000 });
    const warned = await warning.innerText();
    note(
      'before confirming: the deleted league whose 30 days end, named with no reload',
      (await kept()) && warned.includes(demoLeague.name) && warned.includes('30 days'),
      warned.slice(0, 300),
    );
    const confirm = page.locator('form[data-delete-account-confirm]');
    await confirm.locator('input[name="password"]').fill('not the made-up password');
    await confirm.locator('button[type="submit"]').click();
    const wrong = page.locator('[role="alert"][data-delete-account-problem="wrongPassword"]');
    await wrong.waitFor({ timeout: 30_000 });
    note(
      'a wrong password: said on the same page with no reload, nothing deleted',
      (await kept()) &&
        (await wrong.innerText()).includes('Nothing was deleted') &&
        (await confirm.locator('input[name="password"]').inputValue()) === '',
    );
    await atRest(page);
    const afterWrong = await accessibilityProblems(page);
    note('accessibility: the confirm form', afterWrong.length === 0, afterWrong.join('; '));

    await confirm.locator('input[name="password"]').fill(chosenPassword);
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/'),
      confirm.locator('button[type="submit"]').click(),
    ]);
    const notice = page.locator('[role="status"][data-notice]');
    note(
      'deleted: on the front page, told the account was deleted and they are signed out',
      (await notice.count()) === 1 &&
        (await notice.innerText()).includes('Your account was deleted, and you are signed out'),
      page.url(),
    );
    await page.goto(origin + accountPage);
    note(
      'deleted: the account page now asks them to sign in',
      new URL(page.url()).pathname.startsWith('/signin'),
      page.url(),
    );
    await context.close();
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Delete account browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Delete account browser check passed: ${checked.length} checks in a real browser.`);
