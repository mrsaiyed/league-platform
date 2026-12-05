// The exit test's invitation part (step 2.88): the email an invitation sends is captured,
// its link is followed by a new person, who creates an account, accepts, and lands on the
// league's home. It needs the web app on its made-up database (LOCAL_DATA=made-up-database,
// APP_ENV=test), where the web app sends its own invitation emails to the made-up capture
// (record 086) and the kept emails' page shows them (step 2.96); the read-only stand-in has
// no invitations. Every address and name is made up. A helper, not a test (HELPERS in
// scripts/web-browser-chain.mjs); the full set of checks on the screens is
// admins-invitations-test.mjs, this is the path the exit test follows, with axe on each screen.
import { answerNameScreen } from './web-browser-kit.mjs';

const password = 'a made-up chosen password';

async function keptEmail(page, origin, address) {
  for (let tries = 0; tries < 10; tries += 1) {
    await page.goto(`${origin}/signin/kept-emails`);
    const email = page.locator(`li[data-kept-email="${address}"]`).first();
    if ((await email.count()) > 0) return email;
  }
  throw new Error(`no kept email to ${address}`);
}

async function codeFor(page, origin, address) {
  for (let tries = 0; tries < 10; tries += 1) {
    const email = await keptEmail(page, origin, address);
    const code = (await email.locator('code[data-code]').innerText()).trim();
    if (/^\d{6}$/.test(code)) return code;
  }
  throw new Error(`no code for ${address}`);
}

/** Signs `address` up from /signup, reading the code from the kept emails in another tab. */
async function signUp(page, origin, address, [first, last]) {
  await page.goto(`${origin}/signup`);
  await signUpFromHere(page, origin, address, [first, last]);
}

async function signUpFromHere(page, origin, address, [first, last]) {
  await page.getByLabel('Email').fill(address);
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/signup/code'),
    page.getByRole('button', { name: 'Email me a code' }).click(),
  ]);
  const reader = await page.context().newPage();
  const code = await codeFor(reader, origin, address);
  await reader.close();
  await page.getByLabel('Code').fill(code);
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/signup/password'),
    page.getByRole('button', { name: 'Continue' }).click(),
  ]);
  await page.getByLabel('Password').fill(password);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/signup/password'),
    page.getByRole('button', { name: 'Save and sign in' }).click(),
  ]);
  await answerNameScreen(page, first, last);
}

/**
 * Runs the part. `note(label, ok, detail)` records a check; `accessible(page, label)` runs the
 * accessibility checks (the kit's and axe) on the screen the page shows.
 */
export async function followInvitationFromCapturedEmail({ browser, origin, note, accessible }) {
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
  const run = Date.now().toString(36);
  const invited = `exit-${run}@example.test`;
  const ownerContext = await browser.newContext({ ...phone, javaScriptEnabled: true });
  const volunteerContext = await browser.newContext({ ...phone, javaScriptEnabled: true });
  try {
    // The seed league's owner is the made-up address the database's seed gives it.
    const ownerPage = await ownerContext.newPage();
    ownerPage.setDefaultTimeout(60_000);
    await signUp(ownerPage, origin, 'owner@lakeside.example.test', ['Ola', 'Lakeside']);
    await ownerPage.goto(`${origin}/lakeside/admin/settings/admins`);
    const form = ownerPage.locator('form[data-invite-form]');
    await form.getByLabel('Their email address').fill(invited);
    await form.getByLabel('Role').selectOption({ label: 'Scorekeeper' });
    await accessible(ownerPage, 'the Admins page (made-up database, owner)');
    await form.getByRole('button', { name: 'Send the invitation' }).click();
    await ownerPage.getByRole('status').filter({ hasText: 'Invitation sent' }).waitFor();
    note(
      'the invitation is listed',
      (await ownerPage.locator(`li[data-invitation="${invited}"]`).count()) === 1,
    );

    // The captured email, and the link in it.
    const reader = await ownerContext.newPage();
    reader.setDefaultTimeout(60_000);
    const email = await keptEmail(reader, origin, invited);
    await accessible(reader, 'the kept emails page');
    const link = await email
      .locator('a[data-kept-link][href*="/invitation/"]')
      .first()
      .getAttribute('href');
    note(
      'the captured email holds the league’s invitation link',
      /^https?:\/\/[^/]+\/lakeside\/invitation\/[A-Za-z0-9_-]{43}$/.test(link ?? ''),
    );
    if (link === null) return;

    // A new person follows it.
    const page = await volunteerContext.newPage();
    page.setDefaultTimeout(60_000);
    await page.goto(link);
    note(
      'the link lands on the accept page',
      new URL(page.url()).pathname === '/lakeside/invitation',
    );
    await page.locator('[data-invitation-state="visitor"]').waitFor();
    await accessible(page, 'the invitation page (a visitor)');
    await page.getByRole('link', { name: 'Create an account' }).click();
    await page.waitForURL((url) => url.pathname === '/signup');
    await signUpFromHere(page, origin, invited, ['Vic', 'Exit']);
    await page.waitForURL((url) => url.pathname === '/lakeside/invitation');
    const open = page.locator('[data-invitation-state="open"]');
    await open.waitFor();
    note(
      'signed in, it shows the league and the role',
      (await open.innerText()).includes('Lakeside') &&
        (await open.innerText()).includes('Scorekeeper'),
    );
    await accessible(page, 'the invitation page (signed in)');
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/lakeside'),
      page.getByRole('button', { name: 'Accept the invitation' }).click(),
    ]);
    note('accepting lands on the league’s home', new URL(page.url()).pathname === '/lakeside');
    await accessible(page, '/lakeside (after accepting)');
  } finally {
    await ownerContext.close();
    await volunteerContext.close();
  }
}
