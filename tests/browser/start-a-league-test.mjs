// Step 2.289 (T-923, S-284): "Start a league" on the account page, on the made-up DATABASE,
// in a real browser. With START_A_LEAGUE on, a made-up person (Lakeside's admin, who owns no
// league) starts "Lakeside Schools" with the short name left empty, lands on the set-up's
// first screen of /lakeside-schools as its owner, and finds it in their own list; a short
// name another league holds is refused with what was typed kept; fields added to the form
// (another owner, another league) change nothing; the day's limit (2 here) refuses the
// next. With it off, a second server from the same build offers no form, and the same form
// posted to it answers as an unknown address and makes nothing. Nothing leaves this
// computer; every league and person is made up. Builds the app first unless given --no-build.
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
const adminEmail = lakeside.members.find((member) => member.role === 'admin')?.email ?? '';
const ownerEmail = lakeside.owner.email;

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

let on;
let off;
let browser;
const onOrigin = `http://localhost:${await freePort()}`;
const offOrigin = `http://localhost:${await freePort()}`;
const database = { APP_ENV: 'test', LOCAL_DATA: 'made-up-database' };

if (built) {
  on = startNext(['start', '--port', new URL(onOrigin).port], {
    ...database,
    PUBLIC_BASE_URL: onOrigin,
    START_A_LEAGUE: 'on',
    START_A_LEAGUE_PER_DAY: '3',
  });
  off = startNext(['start', '--port', new URL(offOrigin).port], {
    ...database,
    PUBLIC_BASE_URL: offOrigin,
  });
  await step('starting both servers on the made-up database and the browser', async () => {
    await waitFor(`${onOrigin}/`, on, [{ address: '/lakeside/standings' }]);
    await waitFor(`${offOrigin}/`, off, [{ address: '/lakeside/standings' }]);
    browser = await launch();
  });
}

/** A browser signed in as the made-up person `email` on `origin`. */
async function signedInAs(origin, email) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${origin}/signin/made-up-people`);
  const person = page.locator(`li[data-made-up-person="${email}"]`);
  if ((await person.count()) !== 1) throw new Error(`${email} is not listed`);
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
    await answerNameScreen(page, 'Made-up', 'Starter');
  }
  return { context, page };
}

const form = (page) => page.locator('form[data-start-league]');

/**
 * The attack typed into the form's free-text boxes (harmful-text-test.mjs names these boxes
 * in its FIELDS as typed here: the stand-in it runs on cannot draw this form).
 */
const harmfulField = (field) =>
  `"'><img src=x onerror=__ran='${field}' data-ran=${field}><script>__ran='${field}'</script>`;

/** Whether the attack ran or made an element on the page as it now stands. */
const harmOn = (page) =>
  page.evaluate(() => ({
    ran: /** @type {{ __ran?: string }} */ (window).__ran ?? null,
    made: document.querySelectorAll('[data-ran]').length,
  }));

/** Fills the form on the account page and sends it; waits for the next page. */
async function start(page, origin, { name, shortName = '', timeZone = 'America/Chicago' }) {
  await page.goto(`${origin}/account`);
  await form(page).locator('input[name="name"]').fill(name);
  await form(page).locator('input[name="shortName"]').fill(shortName);
  await form(page).locator('select[name="timeZone"]').selectOption(timeZone);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/account' || url.search.includes('startProblem')),
    form(page).locator('button[type="submit"]').click(),
  ]);
  await page.waitForLoadState('load');
}

let actionFields = [];
if (browser !== undefined) {
  const admin = await signedInAs(onOrigin, adminEmail).catch((error) => {
    failures.push(`signing in on the server with it on: ${whatWentWrong(error)}`);
    return undefined;
  });
  await step('with it on: the account page offers the form, readable', async () => {
    await admin.page.goto(`${onOrigin}/account`);
    note('on: the form is offered', (await form(admin.page).count()) === 1);
    const problems = await accessibilityProblems(admin.page);
    note(
      'on: the account page has no accessibility problems',
      problems.length === 0,
      problems.join('; '),
    );
    // The form as it is sent, for the server with it off (the same build, the same action).
    actionFields = await form(admin.page).evaluate((element) =>
      [...new FormData(element).entries()].map(([k, v]) => [k, String(v)]),
    );
  });
  await step(
    'with it on: "Lakeside Schools" is started and its owner lands on the set-up',
    async () => {
      await start(admin.page, onOrigin, { name: 'Lakeside Schools' });
      const url = new URL(admin.page.url());
      note(
        'started: on the set-up of /lakeside-schools',
        url.pathname === '/lakeside-schools/admin/settings/setup',
        url.pathname,
      );
      note('started: no fragment of the account page kept', url.hash === '', url.hash);
      note(
        'started: its first screen is shown',
        (await admin.page.locator('[data-setup-step="type"]').count()) >= 1,
      );
      await admin.page.goto(`${onOrigin}/account`);
      const listed = admin.page.locator('main a[href="/lakeside-schools/admin"]');
      note('started: listed among their leagues with its admin', (await listed.count()) >= 1);
    },
  );
  await step('a short name another league holds is refused, what was typed kept', async () => {
    await start(admin.page, onOrigin, { name: 'Again Lakeside', shortName: 'lakeside' });
    const told = await admin.page.locator('[data-start-league-problems]').innerText();
    note('taken: said in words', told.includes('Another league has that short name'), told);
    note(
      'taken: the name typed is kept',
      (await form(admin.page).locator('input[name="name"]').inputValue()) === 'Again Lakeside',
    );
  });
  await step('fields added to the form name nobody else and no other league', async () => {
    await admin.page.goto(`${onOrigin}/account`);
    await form(admin.page).evaluate((element) => {
      for (const [name, value] of [
        ['ownerAccountId', '00000000-0000-4000-8000-000000000001'],
        ['league', 'lakeside'],
        ['leagueId', '00000000-0000-4000-8000-000000000002'],
      ]) {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = value;
        element.append(input);
      }
    });
    await form(admin.page).locator('input[name="name"]').fill('Second Start');
    await form(admin.page).locator('select[name="timeZone"]').selectOption('Europe/London');
    await Promise.all([
      admin.page.waitForURL((url) => url.pathname !== '/account'),
      form(admin.page).locator('button[type="submit"]').click(),
    ]);
    note(
      'extra fields: a league of their own made',
      new URL(admin.page.url()).pathname === '/second-start/admin/settings/setup',
      admin.page.url(),
    );
  });
  await step('harmful text in both boxes, refused: read back on the account page', async () => {
    await start(admin.page, onOrigin, {
      name: harmfulField('name'),
      shortName: harmfulField('shortName'),
    });
    const kept = await form(admin.page).locator('input[name="name"]').inputValue();
    const keptShort = await form(admin.page).locator('input[name="shortName"]').inputValue();
    const found = await harmOn(admin.page);
    note(
      'harmful: the short name refused, both boxes kept as typed',
      // The short name box holds at most 40 (maxlength): what it held is what was sent.
      kept === harmfulField('name') && keptShort === harmfulField('shortName').slice(0, 40),
      `${kept} | ${keptShort}`,
    );
    note('harmful: nothing ran on the account page', found.ran === null && found.made === 0);
  });
  await step('harmful text as a name, started: read back where the name is shown', async () => {
    await start(admin.page, onOrigin, { name: harmfulField('name'), shortName: 'harm-start' });
    const shown = [];
    for (const address of ['/harm-start/admin/settings/setup', '/harm-start/admin', '/account']) {
      if (new URL(admin.page.url()).pathname !== address)
        await admin.page.goto(`${onOrigin}${address}`);
      const found = await harmOn(admin.page);
      const text = await admin.page.locator('body').innerText();
      shown.push(`${address}: ran ${found.ran}, made ${found.made}`);
      note(
        `harmful: ${address} shows the name as text and runs nothing`,
        text.includes(`onerror=__ran='name'`) && found.ran === null && found.made === 0,
        shown.at(-1),
      );
    }
  });
  await step("the day's limit refuses the next, and makes nothing", async () => {
    await start(admin.page, onOrigin, { name: 'Third Start' });
    const told = await admin.page.locator('[data-start-league-problems]').innerText();
    note('limit: said in words', told.includes('One person may start at most 3 a day'), told);
    const third = await admin.page.goto(`${onOrigin}/third-start/admin`);
    note('limit: nothing made', third?.status() === 404, String(third?.status()));
  });
  await step('Lakeside itself is untouched: its owner still owns it', async () => {
    const owner = await signedInAs(onOrigin, ownerEmail);
    const handOver = await owner.page.goto(`${onOrigin}/lakeside/admin/settings/hand-over`);
    note(
      'isolation: Lakeside still its own owner’s',
      handOver?.status() === 200,
      String(handOver?.status()),
    );
    const other = await owner.page.goto(`${onOrigin}/lakeside-schools/admin`);
    note(
      'isolation: the new league is not theirs',
      other?.status() === 404,
      String(other?.status()),
    );
    await owner.context.close();
  });
  await admin?.context.close();

  await step('a visitor cannot see the new draft league', async () => {
    for (const address of ['/lakeside-schools', '/lakeside-schools/admin']) {
      const answer = await fetch(`${onOrigin}${address}`, { redirect: 'manual' });
      note(`visitor: ${address} answers 404`, answer.status === 404, String(answer.status));
    }
  });
  await step('signed out, the form posted sends to sign-in and makes nothing', async () => {
    const body = new FormData();
    for (const [k, v] of actionFields) body.append(k, v);
    body.set('name', 'Signed Out Start');
    body.set('timeZone', 'America/Chicago');
    const answer = await fetch(`${onOrigin}/account`, { method: 'POST', body, redirect: 'manual' });
    const to = answer.headers.get('location') ?? answer.headers.get('x-action-redirect') ?? '';
    note(
      'signed out: sent to sign-in',
      answer.status === 303 && to.includes('/signin'),
      `${answer.status} ${to}`,
    );
    const made = await fetch(`${onOrigin}/signed-out-start`, { redirect: 'manual' });
    note('signed out: nothing made', made.status === 404, String(made.status));
  });
  await step('with it off: no form, and the action answers as an unknown address', async () => {
    const person = await signedInAs(offOrigin, adminEmail);
    await person.page.goto(`${offOrigin}/account`);
    note('off: no form', (await form(person.page).count()) === 0);
    note(
      'off: no words of it',
      !(await person.page.locator('main').innerText()).includes('Start a league'),
    );
    await person.context.close();
    note(
      'off: the form was read from the server with it on',
      actionFields.some(([k]) => k.startsWith('$ACTION_ID_')),
    );
    const body = new FormData();
    for (const [k, v] of actionFields) body.append(k, v);
    body.set('name', 'Off Start');
    body.set('timeZone', 'America/Chicago');
    const answer = await fetch(`${offOrigin}/account`, {
      method: 'POST',
      body,
      redirect: 'manual',
    });
    note('off: the action answers 404', answer.status === 404, String(answer.status));
    const made = await fetch(`${offOrigin}/off-start/standings`, { redirect: 'manual' });
    note('off: nothing made', made.status === 404, String(made.status));
  });
}

await browser?.close();
on?.child.kill();
off?.child.kill();

if (failures.length > 0) {
  console.error(`Start-a-league browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Start-a-league browser check passed: ${checked.length} checks in a real browser.`);
