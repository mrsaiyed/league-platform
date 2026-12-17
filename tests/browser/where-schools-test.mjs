// Step 2.354, part 2: Admin → Teams → "Where schools are" (S-416), in a real browser at phone
// width (390), against the web app on its made-up database (APP_ENV=test,
// LOCAL_DATA=made-up-database) with 24 made-up schools made at start through the product's
// own commands (LOCAL_SCHOOLS=24: `teams.create_club`, the seed teams first). Nothing leaves this
// computer; every league, school and person is made up. Builds the app first unless given
// --no-build.
//
// The seed league's owner, signed in by the made-up people's page:
// - reads "0 of 24 teams have a place" (the seed season's 6 teams and 18 new ones, each in a school);
// - pastes 23 lines (a school's name, then its ZIP code), one line naming no school and one
//   school with a town of two ("Salado"): reads "23 of 24", the no-school line listed back
//   unsaved with why, the list kept, and the two-choice town asked on the page;
// - picks "Salado, TX" and reads "24 of 24 teams have a place";
// - taps a school's save twice at once: the second tap says nothing of "changed".
// A visitor (signed out) and a scorekeeper are shown none of it. Pictures of the page at the
// four sizes go to test-results/. The page passes the accessibility checks and nothing
// scrolls sideways at 390.
import { mkdirSync } from 'node:fs';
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

const league = 'lakeside';
const phone = { width: 390, height: 844 };
const sizes = [
  phone,
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];
// ZIP codes the bundled tables know, one a school; the 24th school is given a town of two.
const zips =
  '76501 76502 76504 76511 76513 76518 76519 76520 76522 76523 76524 76525 76527 76528 76530 76531 76534 76537 76538 76539 76541 76542 76543'.split(
    ' ',
  );
const school = (n) => `Made-up School ${String(n).padStart(2, '0')}`;
const pasted = [
  ...zips.map((zip, i) => `${school(i + 1)}, ${zip}`),
  'Nowhere Academy, 76544',
  `${school(24)}, Salado`,
].join('\n');

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

const origin = `http://localhost:${await freePort()}`;
const placesAt = `${origin}/${league}/admin/teams/places`;
const server = built
  ? startNext(['start', '--port', new URL(origin).port], {
      APP_ENV: 'test',
      PUBLIC_BASE_URL: origin,
      LOCAL_DATA: 'made-up-database',
      LOCAL_SCHOOLS: '24',
    })
  : null;
let browser = null;
if (server !== null) {
  await step('starting the server on the made-up database and the browser', async () => {
    await waitFor(`${origin}/`, server, [{ address: `/${league}` }]);
    browser = await launch();
  });
}

/** Signs in as the made-up person whose button's name matches `who`; their session. */
async function signIn(who) {
  const context = await browser.newContext({ viewport: phone });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${origin}/signin/made-up-people`);
  const buttons = page.getByRole('button', { name: who });
  if ((await buttons.count()) === 0) {
    const names = await page.getByRole('button').allInnerTexts();
    await context.close();
    throw new Error(`no made-up person ${who}; offered: ${names.join(' | ')}`);
  }
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
    buttons.first().click(),
  ]);
  if (new URL(page.url()).pathname === '/signup/password') {
    await page.getByLabel('Password').fill('a made-up chosen password');
    await Promise.all([
      page.waitForURL((url) => url.pathname !== '/signup/password'),
      page.getByRole('button', { name: 'Save and sign in' }).click(),
    ]);
    await answerNameScreen(page, 'Made-up', 'Person');
  }
  const state = await context.storageState();
  await context.close();
  return state;
}

// The count, by its own mark; lakeside keeps the default team word (S-444, step 2.363).
const countSaid = async (page) => {
  const count = page.locator('[data-places-count]');
  return (await count.count()) === 1 ? (await count.innerText()).trim() : '(no count)';
};

if (browser !== null) {
  let owner;
  await step('the seed league owner signs in', async () => {
    owner = await signIn('Open Lakeside Hoops League as Ola Lakeside');
  });
  if (owner !== undefined) {
    const context = await browser.newContext({ viewport: phone, storageState: owner });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await step('the page lists the 24 schools, none placed', async () => {
      const response = await page.goto(placesAt);
      note(
        '"Where schools are" answers the owner',
        response?.status() === 200,
        String(response?.status()),
      );
      note(
        'it says "0 of 24 teams have a place"',
        (await countSaid(page)) === '0 of 24 teams have a place',
        await countSaid(page),
      );
      // Step 2.362: "Next: check your divisions" waits for the first place.
      note(
        'with no place in, no "Next: check your divisions"',
        (await page.locator('main [data-divisions-link]').count()) === 0,
      );
      const problems = await accessibilityProblems(page);
      note('the page passes the accessibility checks', problems.length === 0, problems.join('; '));
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      note('nothing scrolls sideways at 390', wide <= 390, String(wide));
    });
    await step('a pasted list of 25 lines', async () => {
      await page.getByLabel('The list').fill(pasted);
      await page.getByRole('button', { name: 'Save the list' }).click();
      await page.getByText('Saved 23 places.').waitFor();
      const main = page.locator('main');
      note('23 lines saved, said', (await main.getByText('Saved 23 places.').count()) === 1);
      const next = main.locator('[data-divisions-link]');
      note(
        'once places are in: "Next: check your divisions", to the Divisions page',
        (await next.count()) === 1 &&
          (await next.innerText()).trim() === 'Next: check your divisions' &&
          /\/admin\/season\/divisions\?season=/u.test((await next.getAttribute('href')) ?? ''),
      );
      const unsaved = await main.innerText();
      note(
        'the line naming no school is listed back unsaved, with why',
        unsaved.includes('Nowhere Academy, 76544') &&
          unsaved.includes('No school or team of this season has this name, so it was not saved.'),
      );
      note(
        'the list is kept in its box',
        (await page.getByLabel('The list').inputValue()) === pasted,
      );
      note(
        'the two-choice town is asked on the page',
        unsaved.includes('“Salado” is the name of more than one town. Which one?') &&
          (await page.getByLabel('Salado, TX').count()) >= 1 &&
          (await page.getByLabel('Salado, AR').count()) >= 1,
      );
      await page.reload();
      note(
        'it says "23 of 24 teams have a place"',
        (await countSaid(page)) === '23 of 24 teams have a place',
        await countSaid(page),
      );
    });
    await step('the town of two picked', async () => {
      await page.getByLabel('The list').fill(`${school(24)}, Salado`);
      await page.getByRole('button', { name: 'Save the list' }).click();
      await page.getByLabel('Salado, TX').first().check();
      await page.getByRole('button', { name: 'Use this town' }).first().click();
      await page
        .getByText(/^Saved: Salado, TX/u)
        .first()
        .waitFor();
      await page.reload();
      note(
        'it says "24 of 24 teams have a place"',
        (await countSaid(page)) === '24 of 24 teams have a place',
        await countSaid(page),
      );
    });
    await step('a double tap of one save', async () => {
      const row = page.locator(`[data-place-school="${school(1)}"]`);
      await row.getByRole('textbox').fill('76544');
      await row.getByRole('button', { name: 'Save the place' }).dblclick();
      await row.getByText('Saved: 76544').waitFor();
      note(
        'the second tap says nothing of "changed"',
        !(await row.innerText()).includes('Someone changed this'),
      );
    });
    await step('with scripts off: the page draws and a pasted list saves', async () => {
      const off = await browser.newContext({
        viewport: phone,
        javaScriptEnabled: false,
        storageState: owner,
      });
      const plain = await off.newPage();
      plain.setDefaultTimeout(60_000);
      const response = await plain.goto(placesAt);
      note('with scripts off, the page answers', response?.status() === 200);
      note(
        'with scripts off, it says "24 of 24 teams have a place"',
        (await countSaid(plain)) === '24 of 24 teams have a place',
        await countSaid(plain),
      );
      const typed = `${school(2)}, 76544\nNowhere Academy, 76544`;
      await plain.getByLabel('The list').fill(typed);
      await Promise.all([
        plain.waitForLoadState('load'),
        plain.getByRole('button', { name: 'Save the list' }).click(),
      ]);
      await plain.getByText('Saved 1 place.').waitFor();
      note(
        'with scripts off, the line naming no school is listed back unsaved',
        (await plain.locator('main').innerText()).includes('Nowhere Academy, 76544'),
      );
      note(
        'with scripts off, the list is kept in its box',
        (await plain.getByLabel('The list').inputValue()) === typed,
      );
      await off.close();
    });
    mkdirSync('test-results', { recursive: true });
    for (const size of sizes) {
      await step(`a picture at ${size.width}`, async () => {
        await page.setViewportSize(size);
        await page.goto(placesAt);
        await page.screenshot({
          path: `test-results/where-schools-${size.width}.png`,
          fullPage: true,
        });
      });
    }
    await context.close();
  }

  await step('a visitor is shown none of it', async () => {
    const context = await browser.newContext({ viewport: phone });
    const page = await context.newPage();
    await page.goto(placesAt);
    const text = await page.locator('body').innerText();
    note(
      'a visitor sees no school list',
      !text.includes(school(1)) && !text.includes('have a place'),
    );
    await context.close();
  });
  await step('a scorekeeper is shown none of it', async () => {
    const state = await signIn('Open Lakeside Hoops League as Sky Scorer');
    const context = await browser.newContext({ viewport: phone, storageState: state });
    const page = await context.newPage();
    const response = await page.goto(placesAt);
    const text = await page.locator('body').innerText();
    note(
      'a scorekeeper is refused the page',
      response?.status() === 403,
      String(response?.status()),
    );
    note(
      'a scorekeeper sees no school list',
      !text.includes(school(1)) && !text.includes('have a place'),
    );
    await context.close();
  });
  await browser.close();
}
if (server !== null) server.child.kill();

if (failures.length > 0) {
  console.error(`Where schools are browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Where schools are browser test passed (${checked.length} checks).`);
