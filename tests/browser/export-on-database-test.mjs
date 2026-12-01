// Step 2.132: League settings → Export on the made-up DATABASE, in a real browser. The web
// app runs on its made-up database with the demo-shaped league (APP_ENV=test, LOCAL_DATA=
// made-up-database, LOCAL_DEMO_LEAGUE=on), where it builds an export 6 s after it is asked
// for (LOCAL_EXPORT_DELAY_MS, made-up-export-build.ts), so the page arrives "preparing". Nothing leaves this computer; every league and
// person is made up. Builds the app first unless given --no-build.
//
// The demo league's owner, signed in by "be this made-up person" (a code sign-in, so the
// password was proved within the hour, T-70), finds Export on League settings, presses
// "Prepare export" and sees "ready" on the same page with no reload (T-557: the page is
// the notice); the download is a zip whose teams.csv lists every one of the league's
// teams. Its scorekeeper never sees the row and is refused the page. (A registrar, on the
// made-up stand-in, is refused the page by scripts/check-web-shell.mjs.)
import { demoLeague } from '../../packages/database/src/seed/demo-league-data.ts';
import { readZipFile } from '../../packages/core/src/modules/exports/zip-file.ts';
import { readFileSync } from 'node:fs';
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
const exportPage = `${settingsArea}/export`;
const teamNames = demoLeague.divisions.flatMap((division) => division.teams.map((t) => t.name));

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
    // The app builds the export 6 s after it is asked for, so the page arrives "preparing"
    // and only its own refresh can show "ready" (step 2.132's fix round, M1).
    LOCAL_EXPORT_DELAY_MS: '6000',
    PUBLIC_BASE_URL: origin,
  });
  await step('starting the server on the made-up database and the browser', async () => {
    await waitFor(`${origin}/`, server, [{ address: `/${slug}/standings` }]);
    browser = await launch();
  });
}

/** A browser signed in as the made-up person `email`, by "be this made-up person". */
async function signedInAs(email) {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${origin}/signin/made-up-people`);
  const person = page.locator(`li[data-made-up-person="${email}"]`);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
    person.getByRole('button').first().click(),
  ]);
  // On the made-up database it signs in by an emailed code, as a sign-up does, and the
  // browser is then on "Choose your password" (be-made-up-person.ts), then the name screen.
  if (new URL(page.url()).pathname === '/signup/password') {
    await page.getByLabel('Password').fill('a made-up chosen password');
    await Promise.all([
      page.waitForURL((url) => url.pathname !== '/signup/password'),
      page.getByRole('button', { name: 'Save and sign in' }).click(),
    ]);
    await answerNameScreen(page, 'Made-up', 'Signer');
  }
  return { context, page };
}

if (browser) {
  await step("the owner prepares an export and downloads the league's teams", async () => {
    const { context, page } = await signedInAs(demoLeague.owner.email);
    await page.goto(origin + settings);
    const row = page.locator(`main a[href="${exportPage}"]`);
    note(
      'League settings shows the owner the Export row',
      (await row.count()) === 1,
      `${page.url()} ${(await page.locator('main').first().innerText()).slice(0, 200)}`,
    );
    await Promise.all([page.waitForURL((url) => url.pathname === exportPage), row.click()]);
    await page.getByRole('heading', { level: 1, name: 'Export' }).waitFor();
    const problems = await accessibilityProblems(page);
    note('accessibility: the Export page', problems.length === 0, problems.join('; '));
    await Promise.all([
      page.waitForURL((url) => url.pathname === exportPage),
      page.locator('form[data-form="prepare-export"] button[type="submit"]').click(),
    ]);
    note(
      'the password typed within the hour: back on the Export page, not asked again',
      new URL(page.url()).pathname === exportPage,
      page.url(),
    );
    await page.locator('li[data-export]').first().waitFor();
    // Marked after the page came back from the press: a reload would wipe the mark.
    await page.evaluate(() => {
      window.exportPageNotReloaded = true;
    });
    note(
      'the export arrives still being prepared',
      (await page.locator('li[data-export]').first().getAttribute('data-state')) === 'preparing',
    );
    const ready = page.locator('li[data-export][data-state="ready"]');
    await ready.first().waitFor({ timeout: 120_000 });
    note(
      'the export shows ready on the same page, with no reload',
      (await page.evaluate(() => window.exportPageNotReloaded === true)) &&
        (await page.locator('li[data-export]').count()) === 1,
    );
    note(
      'it says until when it can be downloaded',
      (await ready.first().innerText()).includes('Ready to download until'),
    );
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      ready.first().getByRole('link', { name: 'Download' }).click(),
    ]);
    note('the download is a zip', download.suggestedFilename().endsWith('.zip'));
    const zip = new Uint8Array(readFileSync(await download.path()));
    const files = readZipFile(zip);
    const teams = files.find((file) => file.name === 'teams.csv');
    note('the zip holds teams.csv', teams !== undefined, files.map((f) => f.name).join(', '));
    const text = teams === undefined ? '' : new TextDecoder().decode(teams.bytes);
    const missing = teamNames.filter((name) => !text.includes(name));
    note(
      `teams.csv lists all ${teamNames.length} of the league's teams`,
      teamNames.length > 0 && missing.length === 0,
      missing.join(', '),
    );
    await context.close();
  });

  await step('the scorekeeper never sees the row and is refused the page', async () => {
    const scorer = demoLeague.members.find((member) => member.role === 'scorekeeper');
    if (scorer === undefined) throw new Error('the demo league has no scorekeeper');
    const { context, page } = await signedInAs(scorer.email);
    await page.goto(origin + settings);
    note(
      'League settings shows the scorekeeper no Export row',
      (await page.locator(`a[href="${exportPage}"]`).count()) === 0,
    );
    const answer = await page.goto(origin + exportPage);
    note(
      'the Export page refuses the scorekeeper',
      answer?.status() === 403 &&
        (await page.locator('form[data-form="prepare-export"]').count()) === 0,
      String(answer?.status()),
    );
    await context.close();
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Export browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Export browser check passed: ${checked.length} checks in a real browser.`);
