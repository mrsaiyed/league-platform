// Step 2.75: importing people and teams on the import screen, in a real browser, against the
// web app on its made-up stand-in (APP_ENV=test). Every name is made up.
//
// As the made-up owner of the first league: the template is offered and names the columns;
// a file of 200 people on 20 new teams (and one bad row) is previewed and added; a second
// file naming two of them again (one with a mark on a letter) shows two possible duplicates,
// each told apart by birth year and team with nothing chosen for the admin; it is refused
// until each is chosen (the row named) and until an unlikely birth date is confirmed, keeping
// the choices; then it uses Zoe and adds the rest as new; undo removes exactly what each
// import added; a small file goes through with scripts off (step 2.75 fix 1); and rows of
// one name are added only as the admin answers, kept on a refused page (step 2.296). Accessibility and no sideways scrolling at
// 390 wide. Builds the app first unless given --no-build.
//
// With --on-database (people-import-on-database-test.mjs, step 2.75 fix 2) the same steps run
// on the made-up DATABASE (LOCAL_DATA=made-up-database) in the demo-shaped league, whose
// owner signs in by "be this made-up person"; the app reads each upload itself there, as
// the worker would (made-up-import-read.ts).
import { demoLeague } from '../../packages/database/src/seed/demo-league-data.ts';
import {
  accessibilityProblems,
  axeProblems,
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

const pad = (n) => String(n).padStart(3, '0');
const fileA = [
  'First name,Last name,Birth date,Team,Number,Role',
  ...Array.from({ length: 200 }, (_, i) => {
    const first = i === 0 ? 'Zoe' : `Kid${pad(i)}`;
    return `${first},Madeup${pad(i)},2012-0${(i % 9) + 1}-15,Import Team ${pad(Math.floor(i / 10))},${i % 10},player`;
  }),
  'Nobody,,,,,',
].join('\n');
// Row 2 is "Zoë Madeup000" (the mark ignored), row 3 is "Kid001 Madeup001"; row 4 is new and
// two years old, which the import asks about.
const fileB = [
  'First name,Last name,Birth date',
  'Zoë,Madeup000,',
  'Kid001,MADEUP001,',
  'Newest,Madeup999,2024-06-01',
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
const onDatabase = process.argv.includes('--on-database');
const slug = onDatabase ? demoLeague.slug : 'north-valley';
const screen = `/${slug}/admin/schedule/import`;
if (built) {
  server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    ...(onDatabase ? { LOCAL_DATA: 'made-up-database', LOCAL_DEMO_LEAGUE: 'on' } : {}),
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server, onDatabase ? [{ address: `/${slug}/standings` }] : []);
    browser = await launch();
  });
}

/** The owner's session: the stand-in's made-up token, or one signed in on the database. */
let ownerSession = 'local-owner-token';
if (browser && onDatabase) {
  await step('the owner signs in on the made-up database', async () => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      await page.goto(`${origin}/signin/made-up-people`);
      const person = page.locator(`li[data-made-up-person="${demoLeague.owner.email}"]`);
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
      ownerSession = (await context.cookies()).find((c) => c.name === 'srl_session')?.value ?? '';
      if (ownerSession === '') throw new Error('no session cookie after signing in');
    } finally {
      await context.close();
    }
  });
}

const reportOf = (page) => page.locator('[data-people-import]');
async function upload(page, name, text) {
  await page.getByLabel('People and teams file (CSV)').setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(text),
  });
  await page.getByRole('button', { name: 'Upload people and teams' }).click();
  await page.locator('.ui-notice').first().waitFor();
  if (!new URL(page.url()).searchParams.has('import')) {
    throw new Error(
      `the upload was refused: ${await page.locator('.ui-notice').first().innerText()}`,
    );
  }
  await page.locator('[data-people-import="ready"]').waitFor();
}
async function press(page, button, notice) {
  await page.getByRole('button', { name: button }).click();
  await page.locator('.ui-notice').filter({ hasText: notice }).waitFor();
}
async function checkPage(page, label) {
  await page
    .waitForFunction(() => document.title.trim() !== '', null, { timeout: 5000 })
    .catch(() => {});
  const problems = [...(await accessibilityProblems(page)), ...(await axeProblems(page))];
  note(`accessibility: ${label}`, problems.length === 0, problems.join('; '));
  const [width, inner] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  note(`no sideways scrolling at 390 wide: ${label}`, width <= inner, `${width} > ${inner}`);
}

if (browser) {
  await step('template, preview with duplicates, apply and undo', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      await context.addCookies([{ name: 'srl_session', value: ownerSession, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + screen);
      await page.getByRole('heading', { name: 'Import people and teams' }).waitFor();
      const href = await page.locator('[data-people-template]').getAttribute('href');
      const template = await (await fetch(origin + href)).text();
      note(
        'the template names the columns',
        template === 'First name,Last name,Birth date,Team,Number,Role,Division\n',
        template,
      );

      await upload(page, 'made-up-people.csv', fileA);
      const ready = await reportOf(page).innerText();
      note('the preview counts 200 people', ready.includes('The file names 200 people.'), ready);
      note('the preview counts 200 roster places', ready.includes('200 places on team rosters.'));
      note('the bad row is named', ready.includes('Row 202: '), ready.slice(0, 400));
      const teams = await page.locator('[data-teams-to-create]').innerText();
      note('20 teams to create', (teams.match(/Import Team/g) ?? []).length === 20, teams);
      note(
        'no duplicates in a new league list',
        (await page.locator('[data-people-duplicates]').count()) === 0,
      );
      await checkPage(page, 'the people preview');
      await press(page, 'Add the people and teams', 'The people and teams were added.');
      const madeA = await page.locator('[data-people-created]').innerText();
      note(
        'A added 200 people, 20 teams, 200 places',
        madeA.includes('200 people, 20 teams, 200 places'),
        madeA,
      );
      const importA = new URL(page.url()).searchParams.get('import');

      await page.goto(origin + screen);
      await upload(page, 'made-up-again.csv', fileB);
      const duplicates = page.locator('[data-people-duplicates]');
      note(
        'two possible duplicates are shown',
        (await duplicates.getAttribute('data-people-duplicates')) === '2',
      );
      const rows = await page
        .locator('[data-duplicate-row]')
        .evaluateAll((items) => items.map((i) => i.getAttribute('data-duplicate-row')));
      note('the duplicates are rows 2 and 3', rows.join(',') === '2,3', rows.join(','));
      note(
        'the unlikely age is asked',
        (await page.locator('[data-unlikely-ages="1"]').count()) === 1,
      );
      // Fix 1: each match is told apart by birth year and team, and nothing is chosen for
      // the admin (S-281).
      const zoeChoice = await page.locator('[data-duplicate-row="2"]').innerText();
      note(
        'a match shows its birth year and team',
        zoeChoice.includes('born 2012') && zoeChoice.includes('Import Team 000'),
        zoeChoice,
      );
      note(
        'no choice is made for the admin',
        (await page.locator('[data-people-duplicates] input[type=radio]:checked').count()) === 0,
      );
      await checkPage(page, 'the duplicate preview');
      await page.getByLabel('Keep these birth dates').check();
      await press(page, 'Add the people and teams', 'Choose, for each possible duplicate');
      note('the refusal names row 2', (await page.locator('[data-notice-row="2"]').count()) === 1);
      note(
        'the tick is kept after a refusal',
        await page.getByLabel('Keep these birth dates').isChecked(),
      );
      await page.getByLabel('Keep these birth dates').uncheck();
      await page
        .locator('[data-duplicate-row="2"]')
        .getByRole('radio', { name: /Use Zoe Madeup000/ })
        .check();
      await page.locator('[data-duplicate-row="3"]').getByLabel('Add as a new person').check();
      await press(page, 'Add the people and teams', 'Some birth dates make a person');
      // A refused apply keeps the admin's choices (fix 1).
      note(
        'the choices are kept after a refusal',
        (await page
          .locator('[data-duplicate-row="2"]')
          .getByRole('radio', { name: /Use Zoe Madeup000/ })
          .isChecked()) &&
          (await page
            .locator('[data-duplicate-row="3"]')
            .getByLabel('Add as a new person')
            .isChecked()),
      );
      await page.getByLabel('Keep these birth dates').check();
      await press(page, 'Add the people and teams', 'The people and teams were added.');
      const madeB = await page.locator('[data-people-created]').innerText();
      note(
        'B used Zoe and added Kid001 as new',
        madeB.includes('2 people, 0 teams, 0 places'),
        madeB,
      );

      await press(page, 'Undo this import', 'The import was undone. The people');
      note('B is undone', (await page.locator('[data-people-import="undone"]').count()) === 1);
      await page.goto(`${origin}${screen}?import=${importA}`);
      await press(page, 'Undo this import', 'The import was undone. The people');
      note('A is undone', (await page.locator('[data-people-import="undone"]').count()) === 1);
      // Nobody A added is left: a new file naming them finds no duplicates.
      await page.goto(origin + screen);
      await upload(page, 'made-up-again.csv', fileB);
      note('nothing of A is left', (await page.locator('[data-people-duplicates]').count()) === 0);
    } finally {
      await context.close();
    }
  });

  // Step 2.321: a file of schools only, each with its district, at 390 wide.
  await step('schools into districts: preview, apply and undo', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      await context.addCookies([{ name: 'srl_session', value: ownerSession, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + screen);
      const schools = [
        'Team,District',
        'Made-up School 1,Made-up District North',
        'Made-up School 2,Made-up District South',
        'Made-up School 3,Made-up District North',
      ].join('\n');
      await upload(page, 'made-up-schools.csv', schools);
      const create = await page.locator('[data-divisions-to-create]').innerText();
      note(
        'the preview names the districts to create',
        /to create: Made-up District North( &| and|,) Made-up District South$/.test(create.trim()),
        create,
      );
      const into = await page.locator('[data-division-change="new-team"]').allInnerTexts();
      note(
        'the preview says which district each school goes into',
        into.length === 3 && into[1] === 'Made-up School 2: created in Made-up District South',
        into.join(' | '),
      );
      await checkPage(page, 'the schools preview');
      await press(page, 'Add the people and teams', 'The people and teams were added.');
      const made = await page.locator('[data-divisions-created]').innerText();
      note('the apply says 2 districts made', made.includes('created: 2.'), made);
      await press(page, 'Undo this import', 'The import was undone. The people');
      note(
        'the schools import is undone',
        (await page.locator('[data-people-import="undone"]').count()) === 1,
      );
    } finally {
      await context.close();
    }
  });

  // Fix 1: the same steps work with scripts off: upload, preview, apply and undo post as
  // plain forms.
  await step('scripts off: upload, apply and undo', async () => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      javaScriptEnabled: false,
    });
    try {
      await context.addCookies([{ name: 'srl_session', value: ownerSession, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + screen);
      await upload(page, 'made-up-off.csv', 'First name,Last name\nScriptless,Madeup777');
      note(
        'scripts off: the preview counts 1 person',
        (await reportOf(page).innerText()).includes('The file names 1 person.'),
      );
      await press(page, 'Add the people and teams', 'The people and teams were added.');
      const made = await page.locator('[data-people-created]').innerText();
      note('scripts off: 1 person added', made.includes('1 people, 0 teams, 0 places'), made);
      await press(page, 'Undo this import', 'The import was undone. The people');
      note(
        'scripts off: undone',
        (await page.locator('[data-people-import="undone"]').count()) === 1,
      );
    } finally {
      await context.close();
    }
  });

  // Step 2.296 (S-295): rows of one name in the file are never merged unasked. Two groups:
  // rows 2 and 3, and rows 4 and 5, on two new teams. With scripts off, one answer is
  // refused for the other group (its row named) and kept on the refused page; then both.
  await step('scripts off: rows of one name need an answer, kept when refused', async () => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      javaScriptEnabled: false,
    });
    try {
      await context.addCookies([{ name: 'srl_session', value: ownerSession, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + screen);
      await upload(
        page,
        'made-up-same-name.csv',
        [
          'First name,Last name,Team',
          'Twin,Madeup888,Sameteam Madeup A',
          'twin,MADEUP888,Sameteam Madeup B',
          'Pair,Madeup889,Sameteam Madeup A',
          'Pair,Madeup889,Sameteam Madeup B',
        ].join('\n'),
      );
      note(
        'two groups are asked about, nothing chosen',
        (await page.locator('[data-same-group]').count()) === 2 &&
          (await page.locator('input[name^="same-"]:checked').count()) === 0,
      );
      // Step 2.298: before any answer the count is a range (each group one person, or two).
      const before = await reportOf(page).locator('[data-people-count]').innerText();
      note(
        'unanswered, the preview counts 2 people, or up to 4',
        before ===
          'The file names 2 people, or up to 4 if the same-named rows are different people.',
        before,
      );
      await checkPage(page, 'a preview with rows of one name');
      await page.locator('input[name="same-2"][value="apart"]').check();
      await press(page, 'Add the people and teams', 'Some rows have the same name.');
      note('the refusal names row 4', (await page.locator('[data-notice-row="4"]').count()) === 1);
      note(
        'the refused page keeps the answer given',
        await page.locator('input[name="same-2"][value="apart"]').isChecked(),
      );
      note(
        'and leaves the other unanswered',
        (await page.locator('input[name="same-4"]:checked').count()) === 0,
      );
      const kept = await reportOf(page).locator('[data-people-count]').innerText();
      note(
        'the refused page counts the answered group as two: 3 people, or up to 4',
        kept === 'The file names 3 people, or up to 4 if the same-named rows are different people.',
        kept,
      );
      await page.locator('input[name="same-4"][value="one"]').check();
      await press(page, 'Add the people and teams', 'The people and teams were added.');
      const made = await page.locator('[data-people-created]').innerText();
      note(
        'different people twice, one person once: 3 people on 2 teams',
        made.includes('3 people, 2 teams, 4 places'),
        made,
      );
      await press(page, 'Undo this import', 'The import was undone. The people');
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();
if (failures.length > 0) {
  console.error(
    `People import browser check${onDatabase ? ' (database)' : ''} failed:\n  ${failures.join('\n  ')}`,
  );
  process.exit(1);
}
console.log(
  `People import browser check${onDatabase ? ' on the database' : ''} passed: ${checked.length} checks in a real browser.`,
);
