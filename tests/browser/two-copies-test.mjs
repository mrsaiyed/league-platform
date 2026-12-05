// Step 2.251's Done test: two copies of the web app over one database, as the site runs the
// day it runs as more than one copy. Built like test-copy-test.mjs: the made-up seed
// database served as a PostgreSQL server on 127.0.0.1 (serveMadeUpDatabase) and a fake of
// Supabase Auth (serveFakeSupabaseAuth); the built app started twice with APP_ENV=staging,
// copy A and copy B, on two ports. Cookies ignore ports, so one browser is signed in to both.
// Every key is made up; nothing leaves this computer (T-201). Builds the app first unless
// given --no-build.
//
// With scripts off, the seed owner draws the schedule's "Add round" form on copy B and the
// browser's post of it is sent to copy A instead (the page's own form, its own fields): A
// refuses the date and sends the browser back; B draws that page. It keeps what was typed
// (the round's name and its date) and says why, once: a reload says nothing old. The same
// refused post sent again to B is answered as A answered it. Then a good round: posted to A,
// the same post sent again to B is answered the same, and the round is added once.
import { serveMadeUpDatabase } from '../../packages/database/index.ts';
import { serveFakeSupabaseAuth } from '../../packages/providers/index.ts';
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

const run = Date.now().toString(36);
/** Made up, and the fake's only key. */
const secretKey = `made-up-supabase-secret-key-${run}`;
const seedOwner = 'owner@lakeside.example.test';
const chosenPassword = `a made-up chosen password ${run}`;
const refusedName = `Refused round ${run}`;
const refusedDate = '3027-01-31';
const refusedWhy = 'Choose a date between the years 1900 and 2999.';
const goodName = `Doubled round ${run}`;
const schedule = '/lakeside/admin/schedule';

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

const served = await serveMadeUpDatabase({ underWay: true });
const auth = await serveFakeSupabaseAuth({ secretKey });

/** A deployed copy's settings, pointed at this computer's fakes (test-copy-test.mjs). */
const deployed = (origin) => ({
  APP_ENV: 'staging',
  PUBLIC_BASE_URL: origin,
  LOG_LEVEL: 'info',
  TRUSTED_PROXY: 'none',
  PLATFORM_DATABASE_URL: served.url,
  PLATFORM_DATABASE_SSL: 'off',
  SUPABASE_URL: auth.url,
  SUPABASE_SECRET_KEY: secretKey,
  EMAIL_FROM: 'hello@example.test',
  LOCAL_DATA: '',
  LOCAL_DESIGN: '',
  LOCAL_NOW: '',
  RESEND_API_KEY: '',
  TURNSTILE_SITE_KEY: '',
  TURNSTILE_SECRET_KEY: '',
  DATABASE_URL: '',
});

const copies = [];
if (built) {
  for (const name of ['A', 'B']) {
    const port = await freePort();
    const origin = `http://localhost:${port}`;
    const server = startNext(
      ['start', '--port', String(port), '--hostname', '127.0.0.1'],
      deployed(origin),
    );
    copies.push({ name, origin, server });
  }
}
const [a, b] = copies;
let browser = null;
if (copies.length === 2) {
  await step('starting two copies on the one served database, and the browser', async () => {
    for (const copy of copies) await waitFor(`${copy.origin}/`, copy.server, [{ address: '/' }]);
    browser = await launch();
  });
}

/**
 * Sends the next post of the schedule page `page` makes to `copy` instead of the copy that
 * drew it: the browser's own request, its body and its cookies, with the origin it is sent
 * to; the copy's answer (a redirect, not followed here) is given to the browser, which
 * follows it on the copy that drew the page. Gives the answer's status and address.
 */
async function postTo(page, copy, submit) {
  let answer = null;
  const handler = async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    const headers = { ...request.headers(), origin: copy.origin };
    delete headers.host;
    const response = await route.fetch({
      url: `${copy.origin}${new URL(request.url()).pathname}${new URL(request.url()).search}`,
      headers,
      maxRedirects: 0,
    });
    answer = { status: response.status(), location: response.headers().location ?? '' };
    await route.fulfill({ response });
  };
  await page.route(`**${schedule}**`, handler);
  try {
    // The page the redirect leads to, drawn by the copy the browser is on.
    await Promise.all([
      page.waitForResponse(
        (response) => response.request().method() === 'GET' && response.url().includes(schedule),
      ),
      submit(),
    ]);
    await page.waitForLoadState('load');
  } finally {
    await page.unroute(`**${schedule}**`, handler);
  }
  return answer;
}

/** The "Add round" form of the schedule page as drawn, filled with a round's name and date. */
async function fillAddRound(page, name, date) {
  const form = page.locator('form[data-add-round-form]');
  if (!(await form.isVisible())) await page.locator('details[data-add-round] > summary').click();
  await form.locator('input[name=label]').fill(name);
  await form.locator('input[name=date]').fill(date);
  return () => form.getByRole('button', { name: 'Add round' }).click();
}

/** How many rounds of the schedule, as drawn, carry this name in their heading. */
const roundsNamed = (page, name) => page.locator('[data-round] h2', { hasText: name }).count();

if (browser !== null) {
  await step('the seed owner signs up on copy A', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto(`${a.origin}/signup`);
      await page.getByLabel('Email').fill(seedOwner);
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/signup/code'),
        page.getByRole('button', { name: 'Email me a code' }).click(),
      ]);
      await page.getByLabel('Code').fill(auth.codeFor(seedOwner) ?? '');
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/signup/password'),
        page.getByRole('button', { name: 'Continue' }).click(),
      ]);
      await page.getByLabel('Password').fill(chosenPassword);
      await Promise.all([
        page.waitForURL((url) => url.pathname !== '/signup/password'),
        page.getByRole('button', { name: 'Save and sign in' }).click(),
      ]);
      await answerNameScreen(page, 'Made-up', 'Owner');
      globalThis.signedIn = await context.storageState();
    } finally {
      await context.close();
    }
  });
}

if (browser !== null && globalThis.signedIn !== undefined) {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    storageState: globalThis.signedIn,
  });
  const page = await context.newPage();
  try {
    await step('a refused form posted to A and drawn by B keeps what was typed', async () => {
      const opened = await page.goto(`${b.origin}${schedule}`);
      note('copy B draws the schedule for the owner', opened?.status() === 200);
      const submit = await fillAddRound(page, refusedName, refusedDate);
      // The same request, kept to send again to the other copy below.
      const fields = await page
        .locator('form[data-add-round-form]')
        .evaluate((form) => [...new FormData(form)]);
      const answer = await postTo(page, a, submit);
      note(
        'copy A answers the refused post by sending the browser back to the schedule',
        answer?.status === 303 && answer.location.startsWith(schedule),
        JSON.stringify(answer),
      );
      note('the browser is back on copy B', new URL(page.url()).origin === b.origin, page.url());
      const form = page.locator('form[data-add-round-form]');
      const why = await form.locator('.ui-field-error', { hasText: refusedWhy }).count();
      note('copy B says why the round was refused', why === 1, `${why} reasons said`);
      note(
        'copy B keeps the round’s name as typed',
        (await form.locator('input[name=label]').inputValue()) === refusedName,
      );
      note(
        'copy B keeps the date as typed',
        (await form.locator('input[name=date]').inputValue()) === refusedDate,
      );
      note('the address holds nothing typed', !page.url().includes(run), page.url());
      note('the refused round made no round', (await roundsNamed(page, refusedName)) === 0);

      // Said once: copy A, drawing the page again, says nothing old.
      await page.goto(`${a.origin}${schedule}`);
      note(
        'copy A, drawing the schedule after, says nothing old',
        (await page.getByText(refusedWhy).count()) === 0 &&
          !(await page.content()).includes(refusedName),
      );

      // The same refused post again, now to B: answered as A answered it.
      const again = await sendAgain(b, fields);
      note(
        'the same refused post sent to B is answered as A answered it',
        again.status === answer?.status && again.location === answer?.location,
        `${JSON.stringify(again)} / ${JSON.stringify(answer)}`,
      );
      await page.goto(`${b.origin}${again.location}`);
      note(
        'and B then says why again, with what was typed',
        (await page.getByText(refusedWhy).count()) === 1 &&
          (await page.locator('form[data-add-round-form] input[name=label]').inputValue()) ===
            refusedName,
      );
    });

    await step('a doubled post answered by A is answered the same by B, once', async () => {
      await page.goto(`${a.origin}${schedule}`);
      const before = await roundsNamed(page, goodName);
      const submit = await fillAddRound(page, goodName, '2027-01-31');
      const fields = await page
        .locator('form[data-add-round-form]')
        .evaluate((form) => [...new FormData(form)]);
      const first = await postTo(page, a, submit);
      const second = await sendAgain(b, fields);
      note(
        'copy A adds the round and sends the browser back',
        first?.status === 303 && first.location.startsWith(schedule),
        JSON.stringify(first),
      );
      note(
        'copy B answers the same post as A answered it',
        second.status === first?.status && second.location === first?.location,
        `${JSON.stringify(second)} / ${JSON.stringify(first)}`,
      );
      await page.goto(`${b.origin}${schedule}`);
      const after = await roundsNamed(page, goodName);
      note('the round is added once', before === 0 && after === 1, `${before} then ${after}`);
    });
  } finally {
    await context.close();
  }
}

/** The form's fields posted again, as the browser posted them, to `copy`, with the cookies. */
async function sendAgain(copy, fields) {
  const cookies = globalThis.signedIn.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  const body = new FormData();
  for (const [name, value] of fields) body.append(name, value);
  const response = await fetch(`${copy.origin}${schedule}`, {
    method: 'POST',
    headers: { origin: copy.origin, cookie: cookies },
    body,
    redirect: 'manual',
  });
  await response.arrayBuffer();
  return { status: response.status, location: response.headers.get('location') ?? '' };
}

/** Stops a web app and waits until it has ended, its connections with it. */
function stopped(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    child.once('exit', resolve);
    child.kill();
  });
}

await browser?.close();
for (const copy of copies) await stopped(copy.server.child);
await auth.close();
await served.close();

if (failures.length > 0) {
  console.error(`Two copies browser test failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Two copies browser test passed (${checked.length} checks).`);
