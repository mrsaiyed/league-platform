// Step 2.133 part 3: League settings → Hand over this league, and Leave this league, on
// the made-up DATABASE, in a real browser, with scripts on: every answer appears without a
// reload (a mark on the page's window survives), but for leaving, which lands on home. Lakeside's owner offers the league to
// its admin (a wrong password first), withdraws it, offers again; the admin declines;
// the owner offers once more and the admin accepts. The old owner then leaves the league
// from their list of leagues (a wrong password first) and loses its admin; the new owner
// is told to hand the league over or delete it first. Nothing leaves this computer; every
// league and person is made up. Builds the app first unless given --no-build.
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

const lakeside = seedLeagues.find((league) => league.slug === 'lakeside');
if (lakeside === undefined) throw new Error('the seed leagues have no Lakeside');
const { slug } = lakeside;
const adminEmail = lakeside.members.find((member) => member.role === 'admin')?.email ?? '';
const settingsArea = `/${slug}/admin/settings`;
const settings = `${settingsArea}?section=league`;
const handOverPage = `${settingsArea}/hand-over`;
const leavePage = `/${slug}/my/leave`;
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

/** Puts a mark on the page's own window: a reload would drop it. */
const mark = (page) => page.evaluate(() => (window.handOverMark = 'kept'));
const marked = (page) => page.evaluate(() => window.handOverMark === 'kept');

/** Submits the form marked `name` and waits for `then` to be drawn. */
async function send(page, name, then, password) {
  const form = page.locator(`form[data-form="${name}"]`);
  if (password !== undefined) await form.locator('input[name="password"]').fill(password);
  await form.locator('button[type="submit"]').click();
  await page.locator(then).first().waitFor({ timeout: 30_000 });
}

if (browser) {
  let owner;
  let admin;
  await step('signing in the owner and the admin', async () => {
    owner = await signedInAs(lakeside.owner.email);
    admin = await signedInAs(adminEmail);
  });

  await step('the owner offers the league, then withdraws the offer', async () => {
    const { page } = owner;
    await page.goto(origin + settings);
    const row = page.locator(`main a[data-hand-over-league="owner"][href="${handOverPage}"]`);
    note('League settings shows the owner "Hand over this league"', (await row.count()) === 1);
    await Promise.all([page.waitForURL((url) => url.pathname === handOverPage), row.click()]);
    await page.getByRole('heading', { level: 1, name: 'Hand over this league' }).waitFor();
    const problems = await accessibilityProblems(page);
    note('accessibility: the hand-over page', problems.length === 0, problems.join('; '));
    note(
      '"stay an admin" is ticked at first',
      await page.locator('input[name="stay"]').isChecked(),
    );
    await mark(page);
    await send(page, 'offer-ownership', '[data-hand-over-said="wrongPassword"]', 'not it');
    note('a wrong password: said in place, with no reload', await marked(page));
    await send(page, 'offer-ownership', '[data-ownership-offer-to]', chosenPassword);
    note('offered: the open offer is shown in place, with no reload', await marked(page));
    await send(page, 'withdraw-ownership-offer', '[data-hand-over-said="withdrawn"]');
    note(
      'withdrawn: said in place, the offer form back, with no reload',
      (await marked(page)) &&
        (await page.locator('form[data-form="offer-ownership"]').count()) === 1,
    );
    await send(page, 'offer-ownership', '[data-ownership-offer-to]', chosenPassword);
  });

  await step('the admin sees the offer and declines it', async () => {
    const { page } = admin;
    await page.goto(origin + settings);
    const row = page.locator(`main a[data-hand-over-league="offered"][href="${handOverPage}"]`);
    note('League settings shows the admin the offer', (await row.count()) === 1);
    await Promise.all([page.waitForURL((url) => url.pathname === handOverPage), row.click()]);
    await page.getByRole('heading', { name: 'The owner has offered you this league' }).waitFor();
    await mark(page);
    await send(page, 'decline-ownership', '[data-hand-over-said="declined"]');
    note(
      'declined: said in place, nothing left to answer, with no reload',
      (await marked(page)) &&
        (await page.locator('form[data-form="accept-ownership"]').count()) === 0,
    );
    await page.goto(origin + settings);
    note(
      'declined: League settings no longer shows the offer',
      (await page.locator('a[data-hand-over-league]').count()) === 0,
    );
  });

  await step('the admin, on a page left open, accepts an offer already withdrawn', async () => {
    await owner.page.goto(origin + handOverPage);
    await send(owner.page, 'offer-ownership', '[data-ownership-offer-to]', chosenPassword);
    const { page } = admin;
    await page.goto(origin + handOverPage);
    await page.locator('form[data-form="accept-ownership"]').waitFor();
    await send(owner.page, 'withdraw-ownership-offer', '[data-hand-over-said="withdrawn"]');
    await mark(page);
    await send(page, 'accept-ownership', '[data-hand-over-said="noOpenOffer"]', chosenPassword);
    note(
      'a stale Accept: told the offer is no longer open, the page as it is now, no reload',
      (await marked(page)) &&
        (await page.locator('form[data-form="accept-ownership"]').count()) === 0 &&
        (await page.locator('[role="alert"][data-hand-over-said="noOpenOffer"]').count()) === 1,
    );
  });

  await step('the owner offers again and the admin accepts', async () => {
    await owner.page.goto(origin + handOverPage);
    await send(owner.page, 'offer-ownership', '[data-ownership-offer-to]', chosenPassword);
    const { page } = admin;
    await page.goto(origin + handOverPage);
    await mark(page);
    await send(page, 'accept-ownership', '[data-hand-over-said="accepted"]', chosenPassword);
    note(
      'accepted: said in place, the new owner offered the hand-over form, with no reload',
      (await marked(page)) &&
        (await page.locator('form[data-form="offer-ownership"]').count()) === 1,
    );
  });

  await step('the old owner, on a page left open, withdraws after the accept', async () => {
    const { page } = owner;
    await mark(page);
    await send(page, 'withdraw-ownership-offer', '[data-hand-over-said="notTheOwner"]');
    note(
      'a stale Withdraw: told they no longer own the league, no owner form, no reload',
      (await marked(page)) &&
        (await page.locator('form[data-form="withdraw-ownership-offer"]').count()) === 0 &&
        (await page.locator('form[data-form="offer-ownership"]').count()) === 0,
    );
    await page.goto(origin + settings);
    note(
      'the old owner, now an admin: League settings shows no owner-only row',
      (await page.locator('main a[data-hand-over-league]').count()) === 0 &&
        (await page.locator('main [data-delete-league]').count()) === 0,
    );
    const refused = await page.goto(origin + handOverPage);
    note(
      'the old owner, now an admin: the hand-over page is not theirs',
      refused?.status() === 403 &&
        (await page.locator('form[data-form="offer-ownership"]').count()) === 0,
      String(refused?.status()),
    );
  });

  await step('the old owner leaves; the new owner is told to hand over first', async () => {
    const { page } = owner;
    await page.goto(`${origin}/`);
    const link = page.locator(`a[data-leave-league="${slug}"]`);
    await Promise.all([page.waitForURL((url) => url.pathname === leavePage), link.click()]);
    await page.getByRole('heading', { level: 1, name: 'Leave this league' }).waitFor();
    const problems = await accessibilityProblems(page);
    note('accessibility: the leave page', problems.length === 0, problems.join('; '));
    await mark(page);
    await send(page, 'leave-league', '[data-leave-said="wrongPassword"]', 'not it');
    note('a wrong password: said in place, with no reload', await marked(page));
    const form = page.locator('form[data-form="leave-league"]');
    await form.locator('input[name="password"]').fill(chosenPassword);
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/'),
      form.locator('button[type="submit"]').click(),
    ]);
    const told = page.locator('[role="status"][data-notice="leftLeague"]');
    await told.waitFor();
    note(
      'left: told so on their own home',
      (await told.count()) === 1 && (await told.innerText()).trim().length > 0,
    );
    const refused = await page.goto(origin + settings);
    note(
      'left: the admin is refused to them',
      refused?.status() === 403,
      String(refused?.status()),
    );
    await admin.page.goto(origin + leavePage);
    note(
      'the new owner is told to hand over or delete first, offered no form',
      (await admin.page.locator('[data-leave-owner]').count()) === 1 &&
        (await admin.page.locator('form[data-form="leave-league"]').count()) === 0,
    );
  });
  await owner?.context.close();
  await admin?.context.close();
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Hand-over browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Hand-over browser check passed: ${checked.length} checks in a real browser.`);
