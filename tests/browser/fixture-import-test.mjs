// Step 2.54: the fixture import screen in a real browser, against the web app on its made-up
// stand-in (APP_ENV=test). Nothing leaves this computer; every team, venue and person is
// made up. Builds the app first unless given --no-build (npm run test:web:browser builds it
// once in web-exit-test.mjs, then runs this with --no-build).
//
// As the made-up scheduler of the first league: open the screen, upload a made-up file with
// two bad rows, read the report (each bad row named in plain words, the good games listed),
// add the games to the schedule draft, and undo that, with the draft's count of changes
// going 0, 3, 0. Accessibility checks on each screen (T-186), and no sideways scrolling of
// the page at phone width (A-2). A file just over the import's size limit gets the screen's
// own "too large" notice, not the framework's error. A coach of the same league and the scheduler in another
// league are refused (U-6).
import { readFile } from 'node:fs/promises';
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

// The file's days: over a year after the made-up world's today (it reads this computer's
// clock), so always ahead, whatever day it is run (T-404), and a 30 February that never is.
const worldNow = new Date().toISOString();
const first = leagueDay(worldNow, 400);
const second = leagueDay(worldNow, 407);
const third = leagueDay(worldNow, 414);
const noSuchDay = `${Number(first.slice(0, 4)) + 1}-02-30`;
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

/**
 * Three good games, a team the season does not have (row 4) and a date that does not exist
 * (row 5). Row 3's score carries the overtime mark a league's own sheet writes (step 2.144).
 */
const madeUpFile = [
  'Date,Time,Home,Away,Venue,Court,Home score,Away score',
  `${first},18:00,Lions,Tigers,Central Gym,Court 1,,`,
  `${first},19:30,Hawks,Bears,Central Gym,Court 2,61 OT,60`,
  `${second},18:00,Lions,Comets,Central Gym,Court 1,,`,
  `${noSuchDay},18:00,Tigers,Hawks,Central Gym,Court 1,,`,
  `${second},19:30,Bears,Lions,Central Gym,Court 2,52,47`,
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
const screen = '/north-valley/admin/schedule/import';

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

async function open(page, address) {
  const response = await page.goto(origin + address);
  await page.locator('main').first().waitFor();
  return response;
}
async function accessible(page, label) {
  // After a form's step the page is drawn in place and its title follows a moment later
  // (Next.js streams it); give it a few seconds, and the check below still fails if none comes.
  await page
    .waitForFunction(() => document.title.trim() !== '', null, { timeout: 5000 })
    .catch(() => {});
  const problems = await accessibilityProblems(page);
  note(`accessibility: ${label}`, problems.length === 0, problems.join('; '));
}
async function noSidewaysScroll(page, label) {
  const [width, inner] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  note(`no sideways scrolling at phone width: ${label}`, width <= inner, `${width} > ${inner}`);
}
const shows = async (page, text) => (await page.getByText(text).count()) > 0;
const saidOnce = async (page, text) =>
  (await page.locator('.ui-notice').filter({ hasText: text }).count()) === 1;
// Since T-434 a step's answer is never in the address: at most the import shown.
const addressHoldsNoAnswer = (page) => {
  const words = [...new URL(page.url()).searchParams.keys()];
  return words.every((word) => word === 'import');
};

if (browser) {
  await step('import, apply and undo a file with two bad rows', async () => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
    try {
      await context.addCookies([
        { name: 'srl_session', value: 'local-scheduler-token', url: origin },
      ]);
      const page = await context.newPage();
      await open(page, screen);
      await page.getByRole('heading', { level: 1, name: 'Import games' }).waitFor();
      note('the draft starts empty', await shows(page, 'The schedule draft is empty'));
      await accessible(page, 'the import screen');
      await noSidewaysScroll(page, 'the import screen');

      await page.getByLabel('Spreadsheet file (CSV)').setInputFiles({
        name: 'made-up-fixtures.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(madeUpFile),
      });
      await Promise.all([
        page.waitForURL((url) => url.searchParams.has('import')),
        page.getByRole('button', { name: 'Upload and check' }).click(),
      ]);
      await page.getByText('2 rows will be left out').waitFor();
      note('the upload is said once', await saidOnce(page, 'The file was uploaded.'));
      note('the address holds the import and no answer', addressHoldsNoAnswer(page));
      note('the report names the file', await shows(page, 'File: made-up-fixtures.csv'));
      note('the report counts the good games', await shows(page, '3 games can be added.'));
      // Step 2.165: the report writes a time as the games list does, and names the zone once.
      const table = page.getByRole('region', { name: 'Games in the file' });
      const cells = await table.getByRole('cell').allTextContents();
      note('the report writes 18:00 as "6:00 PM"', cells.includes('6:00 PM'), cells.join(' | '));
      note('the report writes no time as "18:00"', !cells.includes('18:00'));
      note('the report writes no day as "2026-11-22"', !cells.includes(first));
      note(
        'the import page names the zone once',
        (await page.locator('[data-times-zone]').count()) === 1,
      );
      const problems = await page
        .getByRole('region', { name: '2 rows will be left out' })
        .getByRole('listitem')
        .allTextContents();
      note(
        'each bad row is named with its problem in words',
        problems.length === 2 &&
          problems[0].startsWith('Row 4: ') &&
          problems[1].startsWith('Row 5: ') &&
          problems.every((p) => p.length > 'Row 4: '.length + 5),
        JSON.stringify(problems),
      );
      note(
        'the unknown team is named in its row',
        problems.some((p) => p.includes('Comets')),
        JSON.stringify(problems),
      );
      const rows = await page
        .getByRole('region', { name: 'Games in the file' })
        .locator('tbody tr');
      note('the good games are listed with their teams', (await rows.count()) === 3);
      note('a final score is shown', await shows(page, '52–47'));
      // Step 2.144: "61 OT" in the file is the overtime mark, and the preview says so.
      const scoreCells = await rows.locator('td:last-child').allInnerTexts();
      note(
        'a score marked overtime is shown with "OT"',
        scoreCells.includes('61–60 OT'),
        scoreCells.join(' | '),
      );
      note(
        'a score not marked shows no "OT"',
        scoreCells.includes('52–47'),
        scoreCells.join(' | '),
      );
      note(
        'the report counts the overtime score',
        (await page.locator('[data-overtime-scores]').innerText()).trim() ===
          '1 of those scores is marked as decided in overtime.',
      );
      await accessible(page, 'the report');
      await noSidewaysScroll(page, 'the report');

      await page.getByRole('button', { name: 'Add 3 games to the schedule draft' }).click();
      await page.getByText('The games were added to the schedule draft.').waitFor();
      note('the address after adding holds no answer', addressHoldsNoAnswer(page));
      note(
        'the draft now holds the three games',
        await shows(page, 'The schedule draft has 3 changes that are not published yet.'),
      );
      note(
        'the waiting score is explained',
        await shows(page, '2 final scores will be recorded once their games are published.'),
      );
      await accessible(page, 'after adding the games');
      const imported = new URL(page.url()).searchParams.get('import');
      await page.reload();
      await page.getByText('The schedule draft has 3 changes').waitFor();
      note(
        'a reload does not say the games were added again',
        (await page.getByText('The games were added to the schedule draft.').count()) === 0,
      );
      // An address with the old answer's words in it says nothing: no step, no clashes.
      for (const words of ['done=apply&clashes=7', 'done=undo', 'problem=file-too-large']) {
        await open(page, `${screen}?import=${imported}&${words}`);
        note(
          `a typed address (${words}) says nothing`,
          (await page
            .locator('.ui-notice[data-kind=saved], .ui-notice[data-kind=error]')
            .count()) === 0 && !(await shows(page, 'clash')),
        );
      }

      // The report's own undo; the list of past imports (step 2.166) has one too.
      await page
        .locator('.admin-import-report')
        .getByRole('button', { name: 'Undo this import' })
        .click();
      await page.getByText('The import was undone.', { exact: false }).first().waitFor();
      note('undo empties the draft again', await shows(page, 'The schedule draft is empty'));
      note(
        'the import says it was undone',
        await shows(page, 'This import was undone: its games were taken out of the draft.'),
      );
      note(
        'an undone import offers neither add nor undo',
        (await page
          .getByRole('button', { name: /Add .* to the schedule draft|Undo this import/ })
          .count()) === 0,
      );
      await accessible(page, 'after undoing');
    } finally {
      await context.close();
    }
  });

  await step(
    'the template downloads, and filled in imports with no problems (step 2.144)',
    async () => {
      const context = await browser.newContext({ acceptDownloads: true });
      try {
        await context.addCookies([
          { name: 'srl_session', value: 'local-scheduler-token', url: origin },
        ]);
        const page = await context.newPage();
        await open(page, screen);
        const [download] = await Promise.all([
          page.waitForEvent('download', { timeout: 15_000 }),
          page.locator('a[data-fixtures-template]').click(),
        ]);
        const saved = await download.path();
        const template = saved === null ? '' : await readFile(saved, 'utf8');
        note(
          'the template is the seed import file with no games',
          template === 'Game number,Round,Date,Time,Home,Away,Venue,Home score,Away score\n',
          JSON.stringify(template),
        );
        await page.getByLabel('Spreadsheet file (CSV)').setInputFiles({
          name: 'filled-template.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(`${template}1,,${third},18:00,Lions,Tigers,Central Gym,,\n`),
        });
        await Promise.all([
          page.waitForURL((url) => url.searchParams.has('import')),
          page.getByRole('button', { name: 'Upload and check' }).click(),
        ]);
        await page.getByText('1 game can be added.').waitFor();
        note(
          'the filled-in template has no problem rows',
          !(await shows(page, 'will be left out')),
        );
      } finally {
        await context.close();
      }
    },
  );

  // Step 2.166's Done test, with scripts on and off at 390 wide: a file's "Week 1" and
  // "Week 2" become the draft's rounds; the owner leaves, comes back and undoes it from the
  // list of past imports; the same file again is answered before anything is added.
  for (const [scripts, label, offset] of [
    [true, 'scripts on', 430],
    [false, 'scripts off', 460],
  ]) {
    await step(`rounds, a past import's undo and a file added twice (${label})`, async () => {
      const day = (n) => leagueDay(worldNow, offset + n);
      const fileName = `weeks-${scripts ? 'on' : 'off'}.csv`;
      const weeks = [
        'Date,Time,Home,Away,Venue,Court,Round',
        `${day(0)},18:00,Lions,Tigers,Central Gym,Court 1,Week 1`,
        `${day(0)},19:30,Hawks,Bears,Central Gym,Court 2,Week 1`,
        `${day(7)},18:00,Tigers,Hawks,Central Gym,Court 1,Week 2`,
        `${day(7)},19:30,Bears,Lions,Central Gym,Court 2,Week 2`,
      ].join('\n');
      const context = await browser.newContext({
        javaScriptEnabled: scripts,
        viewport: { width: 390, height: 844 },
      });
      try {
        await context.addCookies([
          { name: 'srl_session', value: 'local-scheduler-token', url: origin },
        ]);
        const page = await context.newPage();
        const upload = async () => {
          await open(page, screen);
          await page.getByLabel('Spreadsheet file (CSV)').setInputFiles({
            name: fileName,
            mimeType: 'text/csv',
            buffer: Buffer.from(weeks),
          });
          await Promise.all([
            page.waitForURL((url) => url.searchParams.has('import')),
            page.getByRole('button', { name: 'Upload and check' }).click(),
          ]);
          await page.getByText('4 games can be added.').waitFor();
        };
        await upload();
        note(
          `the first upload names no game as already there (${label})`,
          (await page.locator('[data-already-scheduled]').count()) === 0,
        );
        await page.getByRole('button', { name: 'Add 4 games to the schedule draft' }).click();
        await page.getByText('The games were added to the schedule draft.').waitFor();
        note(
          `the draft holds two rounds and four games (${label})`,
          await shows(page, 'The schedule draft has 6 changes that are not published yet.'),
        );

        // The owner leaves for the schedule, which shows the file's rounds, and comes back.
        await open(page, '/north-valley/admin/schedule');
        const schedule = await page.locator('main').innerText();
        note(
          `the schedule shows the rounds "Week 1" and "Week 2" (${label})`,
          schedule.includes('Week 1') && schedule.includes('Week 2'),
        );
        await upload();
        const already = page.locator('.ui-notice[data-already-scheduled]');
        note(
          `the same file again is answered before anything is added (${label})`,
          (await already.count()) === 1 &&
            (await already.innerText()).startsWith(
              '4 of these games are already in the schedule (rows 2, 3, 4, and 5).',
            ),
        );
        note(
          `each game already there is marked in its row (${label})`,
          (await page.locator('tbody tr[data-already-scheduled]').count()) === 4,
        );
        note(
          `nothing was added by the second upload (${label})`,
          await shows(page, 'The schedule draft has 6 changes that are not published yet.'),
        );
        await accessible(page, `a file added twice (${label})`);
        await noSidewaysScroll(page, `a file added twice (${label})`);

        await open(page, screen);
        const past = page.locator('[data-past-imports] li').filter({ hasText: fileName });
        note(`the past import is listed after leaving (${label})`, (await past.count()) === 1);
        note(
          `the past import says what it added (${label})`,
          (await past.innerText()).includes('4 games'),
        );
        await accessible(page, `the past imports (${label})`);
        await noSidewaysScroll(page, `the past imports (${label})`);
        await past.getByRole('button', { name: 'Undo this import' }).click();
        await page.getByText('The import was undone.', { exact: false }).first().waitFor();
        note(
          `undo from the list empties the draft (${label})`,
          await shows(page, 'The schedule draft is empty'),
        );
        await open(page, screen);
        const undone = page.locator('[data-past-imports] li').filter({ hasText: fileName });
        note(
          `the undone import stays listed, says so and offers no undo (${label})`,
          (await undone.getAttribute('data-undo')) === 'undone' &&
            (await undone.innerText()).includes('Undone') &&
            (await undone.getByRole('button').count()) === 0,
        );
      } finally {
        await context.close();
      }
    });
  }

  // Step 2.326 (S-351, T-1000), with scripts on and off at 390 wide: a game the schedule has
  // with home and away swapped is named; the admin ticks it to leave it out, and only the
  // other row is added.
  for (const [scripts, label, offset] of [
    [true, 'scripts on', 490],
    [false, 'scripts off', 520],
  ]) {
    await step(`a swapped-sides row left out is not added (${label})`, async () => {
      const day = (n) => leagueDay(worldNow, offset + n);
      const firstName = `pair-${scripts ? 'on' : 'off'}.csv`;
      const secondName = `swapped-${scripts ? 'on' : 'off'}.csv`;
      const firstFile = [
        'Date,Time,Home,Away,Venue,Court',
        `${day(0)},18:00,Lions,Tigers,Central Gym,Court 1`,
        `${day(0)},19:30,Hawks,Bears,Central Gym,Court 2`,
      ].join('\n');
      // Row 2 is the first file's first game with the sides swapped; row 3 is new.
      const secondFile = [
        'Date,Time,Home,Away,Venue,Court',
        `${day(0)},20:00,Tigers,Lions,Central Gym,Court 1`,
        `${day(7)},18:00,Lions,Hawks,Central Gym,Court 1`,
      ].join('\n');
      const context = await browser.newContext({
        javaScriptEnabled: scripts,
        viewport: { width: 390, height: 844 },
      });
      try {
        await context.addCookies([
          { name: 'srl_session', value: 'local-scheduler-token', url: origin },
        ]);
        const page = await context.newPage();
        const upload = async (name, text) => {
          await open(page, screen);
          await page.getByLabel('Spreadsheet file (CSV)').setInputFiles({
            name,
            mimeType: 'text/csv',
            buffer: Buffer.from(text),
          });
          await Promise.all([
            page.waitForURL((url) => url.searchParams.has('import')),
            page.getByRole('button', { name: 'Upload and check' }).click(),
          ]);
          await page.getByText('2 games can be added.').waitFor();
        };
        await upload(firstName, firstFile);
        await page.getByRole('button', { name: 'Add 2 games to the schedule draft' }).click();
        await page.getByText('The games were added to the schedule draft.').waitFor();
        note(
          `the first file adds two games (${label})`,
          await shows(page, 'The schedule draft has 2 changes that are not published yet.'),
        );

        await upload(secondName, secondFile);
        const likely = page.locator('.ui-notice[data-likely-repeats]');
        note(
          `the swapped game is named as a likely repeat (${label})`,
          (await likely.count()) === 1 &&
            (await likely.innerText()).startsWith(
              '1 of these games is likely already in the schedule with home and away swapped (row 2).',
            ),
        );
        note(
          `only the swapped row is marked (${label})`,
          (await page.locator('tbody tr[data-likely-repeat]').count()) === 1,
        );
        const fieldset = page.locator('fieldset[data-leave-out]');
        note(
          `the leave-out boxes offer row 2 only (${label})`,
          (await fieldset.getByRole('checkbox').count()) === 2 &&
            (await fieldset.getByLabel('Leave out row 2').count()) === 1 &&
            (await fieldset.getByLabel('Leave out row 3').count()) === 0,
        );
        // Nothing of the fieldset is cut at 390 wide: it fits the screen and no label overflows.
        const cut = await fieldset.evaluate((box) => {
          const out = [];
          const edge = document.documentElement.clientWidth;
          for (const el of [box, ...box.querySelectorAll('legend, label')]) {
            const r = el.getBoundingClientRect();
            if (r.left < 0 || r.right > edge || el.scrollWidth > el.clientWidth + 1) {
              out.push(`${el.tagName} "${el.textContent.trim()}" ${r.left}-${r.right}`);
            }
          }
          return out;
        });
        note(
          `the leave-out boxes are not cut at 390 wide (${label})`,
          cut.length === 0,
          cut.join('; '),
        );
        await accessible(page, `the leave-out boxes (${label})`);
        await noSidewaysScroll(page, `the leave-out boxes (${label})`);

        await fieldset.getByLabel('Leave out row 2').check();
        await page.getByRole('button', { name: 'Add 2 games to the schedule draft' }).click();
        await page.getByText('The games were added to the schedule draft.').waitFor();
        note(
          `the row left out is not added and the other is (${label})`,
          await shows(page, 'The schedule draft has 3 changes that are not published yet.'),
        );

        // Put the draft back. Once the second import is undone the draft is a new version, so
        // the first can no longer be undone (S-332): the draft is discarded instead.
        await open(page, screen);
        await page
          .locator('[data-past-imports] li')
          .filter({ hasText: secondName })
          .getByRole('button', { name: 'Undo this import' })
          .click();
        await page.getByText('The import was undone.', { exact: false }).first().waitFor();
        note(
          `undoing the second import takes out its one game (${label})`,
          await shows(page, 'The schedule draft has 2 changes that are not published yet.'),
        );
        await open(page, '/north-valley/admin/schedule');
        await page.getByText('Discard the draft', { exact: true }).click();
        await page.getByRole('button', { name: 'Discard all draft changes' }).click();
        await page.getByText('The draft was discarded.').first().waitFor();
        await open(page, screen);
        note(
          `the draft is empty again (${label})`,
          await shows(page, 'The schedule draft is empty'),
        );
      } finally {
        await context.close();
      }
    });
  }

  await step('a file just over the import limit gets our own notice', async () => {
    // About 850 KB: over the import's limit (800 KB), under the 2 MB a server action may
    // read (next.config.ts), so it must reach our check and not the framework's error.
    const row = `${first},18:00,Lions,Tigers,Central Gym,Court 1,,\n`;
    const big = `Date,Time,Home,Away,Venue,Court,Home score,Away score\n${row.repeat(
      Math.ceil(850_000 / row.length),
    )}`;
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
    try {
      await context.addCookies([
        { name: 'srl_session', value: 'local-scheduler-token', url: origin },
      ]);
      const page = await context.newPage();
      await open(page, screen);
      await page.getByLabel('Spreadsheet file (CSV)').setInputFiles({
        name: 'too-big.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(big),
      });
      await page.getByRole('button', { name: 'Upload and check' }).click();
      await page.getByText('The file is too large to import at once').waitFor();
      note(
        'a file over the limit is refused in plain words',
        await saidOnce(page, 'The file is too large to import at once'),
      );
      note('the refusal is not in the address', addressHoldsNoAnswer(page));
      await page.reload();
      await page.getByRole('heading', { level: 1, name: 'Import games' }).waitFor();
      note(
        'a reload does not repeat the refusal',
        !(await shows(page, 'The file is too large to import at once')),
      );
      await accessible(page, 'the too-large notice');
    } finally {
      await context.close();
    }
  });

  await step('people without the schedule are refused', async () => {
    for (const [token, address, label] of [
      ['local-coach-token', screen, 'a coach of the league'],
      ['local-scheduler-token', '/harbor-city/admin/schedule/import', "another league's scheduler"],
    ]) {
      const context = await browser.newContext();
      try {
        await context.addCookies([{ name: 'srl_session', value: token, url: origin }]);
        const page = await context.newPage();
        const response = await open(page, address);
        await page
          .getByText(/you do not have access/i)
          .first()
          .waitFor();
        note(`${label} is refused`, response?.status() === 403);
        note(
          `${label} sees no upload form`,
          (await page.getByLabel('Spreadsheet file (CSV)').count()) === 0,
        );
      } finally {
        await context.close();
      }
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Fixture import browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Fixture import browser check passed: ${checked.length} checks in a real browser.`);
