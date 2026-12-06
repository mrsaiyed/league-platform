// Step 2.336: an import's final scores are recorded from the website, in a real browser,
// against the web app on its made-up stand-in (APP_ENV=test). Every team, venue and person
// is made up. Builds the app first unless given --no-build.
//
// As the made-up owner at phone width: import a file with two other schools' final scores
// and add its games to the draft; the import's "Record the final scores" says both wait for
// their games to be published; "Publish this schedule" records them and says so, and the
// public standings count both results. A second file and a second publish record nothing
// twice: the standings stay as they were and the publish says nothing about scores.
import {
  accessibilityProblems,
  buildNext,
  freePort,
  leagueDay,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';

const worldNow = new Date().toISOString();
const day = (n) => leagueDay(worldNow, n);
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

/** Two other schools' final scores, and a game with none. */
const scoredFile = [
  'Date,Time,Home,Away,Venue,Court,Home score,Away score',
  `${day(500)},18:00,Lions,Tigers,Central Gym,Court 1,,`,
  `${day(500)},19:30,Hawks,Bears,Central Gym,Court 2,61,60`,
  `${day(507)},19:30,Bears,Lions,Central Gym,Court 2,52,47`,
].join('\n');
/** A second file, with no scores, to publish again. */
const laterFile = [
  'Date,Time,Home,Away,Venue,Court,Home score,Away score',
  `${day(514)},18:00,Tigers,Hawks,Central Gym,Court 1,,`,
].join('\n');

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
const importScreen = '/north-valley/admin/schedule/import';
const scheduleScreen = '/north-valley/admin/schedule';
const phone = { width: 390, height: 844 };

if (built) {
  server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

/** Games played by each team in the public standings, read signed out. */
async function gamesPlayed() {
  const context = await browser.newContext({ viewport: phone });
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/north-valley/standings`);
    await page.locator('main table').first().waitFor();
    // Every table of the season (a league's divisions each have their own).
    return await page.evaluate(() => {
      const played = {};
      const heads = [];
      let at = -1;
      for (const table of document.querySelectorAll('main table')) {
        const own = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
        const gp = own.indexOf('GP');
        heads.push(own.join(' | '));
        if (gp < 0) continue;
        at = gp;
        for (const row of table.querySelectorAll('tbody tr')) {
          const cells = [...row.querySelectorAll('th, td')].map((c) => c.textContent.trim());
          for (const team of ['Lions', 'Tigers', 'Hawks', 'Bears']) {
            if (cells.some((c) => c.includes(team))) played[team] = Number(cells[gp]);
          }
        }
      }
      return { at, heads, played };
    });
  } finally {
    await context.close();
  }
}

async function accessible(page, label) {
  await page.waitForFunction(() => document.title.trim() !== '', null, { timeout: 5000 });
  const problems = await accessibilityProblems(page);
  note(`accessibility: ${label}`, problems.length === 0, problems.join('; '));
}

async function importFile(page, name, text, games) {
  await page.goto(origin + importScreen);
  await page.getByRole('heading', { level: 1, name: 'Import games' }).waitFor();
  await page.getByLabel('Spreadsheet file (CSV)').setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(text),
  });
  await Promise.all([
    page.waitForURL((url) => url.searchParams.has('import')),
    page.getByRole('button', { name: 'Upload and check' }).click(),
  ]);
  const add = page.getByRole('button', { name: `Add ${games} to the schedule draft` });
  await add.waitFor();
  await add.click();
  await page.getByText('The games were added to the schedule draft.').waitFor();
}

async function publish(page) {
  await page.goto(origin + scheduleScreen);
  const button = page.locator('button', { hasText: 'Publish this schedule' });
  await button.click();
  await page.locator('[data-notice=done][data-published]').waitFor();
  return page.locator('[data-notice=done][data-published]');
}

if (browser) {
  await step('two final scores recorded on publishing, and nothing twice', async () => {
    const before = await gamesPlayed();
    note('the standings have a games-played column', before.at >= 0, before.heads.join(' | '));
    const context = await browser.newContext({ viewport: phone });
    try {
      await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      await importFile(page, 'other-schools.csv', scoredFile, '3 games');

      // Before the publish the import's own button says both scores wait.
      const past = page.locator('[data-past-import]').first();
      note(
        'the past import says two scores are not recorded yet',
        (await past.locator('[data-scores-waiting="2"]').innerText()).trim() ===
          '2 final scores not recorded yet',
      );
      await past.getByRole('button', { name: 'Record the final scores' }).click();
      await page.getByText('The final scores this import carried were looked at again.').waitFor();
      const lines = await page.locator('[data-recorded-scores]').allInnerTexts();
      note(
        'the button says none were recorded and both wait for their games',
        JSON.stringify(lines) ===
          JSON.stringify([
            '0 final scores were recorded.',
            '2 are waiting: their games are not published yet.',
          ]),
        JSON.stringify(lines),
      );
      note(
        'the address holds no answer',
        [...new URL(page.url()).searchParams.keys()].every((w) => w === 'import'),
      );
      await accessible(page, 'the import page after "Record the final scores"');

      const said = await publish(page);
      const scores = said.locator('[data-published-scores]');
      note(
        'the publish says both scores were recorded',
        (await scores.innerText()).includes('2 final scores were recorded.'),
        await scores.innerText(),
      );
      note(
        'the address after publishing holds no answer',
        !new URL(page.url()).searchParams.has('scores'),
      );
      await accessible(page, 'the schedule after publishing');

      const after = await gamesPlayed();
      const grew = (team) => (after.played[team] ?? NaN) - (before.played[team] ?? NaN);
      note(
        'the standings count both results',
        grew('Hawks') === 1 && grew('Bears') === 2 && grew('Lions') === 1 && grew('Tigers') === 0,
        `${JSON.stringify(before.played)} -> ${JSON.stringify(after.played)}`,
      );

      // A second file and a second publish: nothing is recorded twice.
      await importFile(page, 'later.csv', laterFile, '1 game');
      note(
        'no past import offers to record scores any more',
        (await page.getByRole('button', { name: 'Record the final scores' }).count()) === 0,
      );
      const again = await publish(page);
      note(
        'the second publish says nothing about scores',
        (await again.locator('[data-published-scores]').count()) === 0,
      );
      const last = await gamesPlayed();
      note(
        'the standings are as they were after the second publish',
        JSON.stringify(last.played) === JSON.stringify(after.played),
        `${JSON.stringify(after.played)} -> ${JSON.stringify(last.played)}`,
      );
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Imported scores browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Imported scores browser check passed: ${checked.length} checks in a real browser.`);
