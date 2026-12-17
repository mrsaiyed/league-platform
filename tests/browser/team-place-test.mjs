// Step 2.354, part 4: "Where the team is (staff only)" on a team's page, and a venue's ZIP
// code, in a real browser at phone width (390), against the web app on its made-up database
// (APP_ENV=test, LOCAL_DATA=made-up-database) with 24 made-up schools (LOCAL_SCHOOLS=24).
// Nothing leaves this computer; every league, school and person is made up. Builds the app
// first unless given --no-build.
//
// The seed league's owner, signed in by the made-up people's page:
// - adds a venue with ZIP code 76501, and sees a ZIP offered from an address ending in five
//   digits;
// - places 23 schools by a pasted list (so the team has others to be near and far from);
// - on the first team's page sets its home gym, then a ZIP code, then a town of two
//   ("Salado": asked, then "Salado, TX"), each time seeing "Found", its nearest and farthest
//   teams with miles and a rough time by car;
// - with scripts off, saves a ZIP code and sees "Found".
// A visitor and a scorekeeper see none of it. Pictures at 390 go to test-results/.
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
// ZIP codes the bundled tables know, one a school; the 24th school is given a town of two.
const zips =
  '76501 76502 76504 76511 76513 76518 76519 76520 76522 76523 76524 76525 76527 76528 76530 76531 76534 76537 76538 76539 76541 76542 76543'.split(
    ' ',
  );
const school = (n) => `Made-up School ${String(n).padStart(2, '0')}`;
const pasted = [...zips.map((zip, i) => `${school(i + 1)}, ${zip}`)].join('\n');

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

const origin = `http://localhost:${await freePort()}`;
const placesAt = `${origin}/${league}/admin/teams/places`;
const venuesAt = `${origin}/${league}/admin/schedule/venues`;
const teamsAt = `${origin}/${league}/admin/teams`;
const districtsAt = `${origin}/${league}/admin/season/divisions`;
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

const mainText = async (page) => page.locator('main').innerText();
/** The team page's place section, by its own mark. */
const section = (page) => page.locator('#team-place');
const placeForm = (page) =>
  section(page).locator('form', { has: page.locator('input[name=place]') });

/** Saves the team place form and waits for the page to answer. */
async function savePlace(page, choose) {
  const form = placeForm(page);
  await choose(form);
  await Promise.all([
    page.waitForLoadState('load'),
    form.getByRole('button', { name: 'Save where the team is' }).click(),
  ]);
}

/** Found, nearest and farthest, each with miles and a rough time. */
async function seesFound(page, label, found) {
  const shown = section(page);
  await shown.locator('[data-place-kept][data-found=yes]', { hasText: found }).waitFor();
  const near = await shown.locator('[data-place-away=nearest]').innerText();
  const far = await shown.locator('[data-place-away=farthest]').innerText();
  note(`${label}: "Found" says ${found}`, true);
  note(
    `${label}: nearest and farthest, each with miles and a rough time by car`,
    /Nearest/u.test(near) &&
      /Farthest/u.test(far) &&
      /(about \d+ miles?|under a mile)/u.test(near) &&
      /(about \d+ miles?|under a mile)/u.test(far) &&
      /roughly .* by car/u.test(near) &&
      /roughly .* by car/u.test(far),
    `${near} | ${far}`,
  );
}

let teamAt = '';
let teamName = '';
if (browser !== null) {
  let owner;
  await step('the seed league owner signs in', async () => {
    owner = await signIn('Open Lakeside Hoops League as Ola Lakeside');
  });
  if (owner !== undefined) {
    const context = await browser.newContext({ viewport: phone, storageState: owner });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await step("a venue's ZIP code", async () => {
      await page.goto(venuesAt);
      const form = page.locator('form', {
        has: page.getByRole('button', { name: 'Add the venue', exact: true }),
      });
      await form.locator('input[name=name]').fill('Made-up Home Gym');
      await form.locator('input[name=postalCode]').fill('76501');
      await form.getByRole('button', { name: 'Add the venue', exact: true }).click();
      const venue = page
        .locator('section.admin-venue')
        .filter({ has: page.locator('h2', { hasText: 'Made-up Home Gym' }) });
      await venue.waitFor();
      note(
        "the venue's ZIP code is kept",
        (await venue.locator('input[name=postalCode]').first().inputValue()) === '76501',
      );
      const second = page.locator('form', {
        has: page.getByRole('button', { name: 'Add the venue', exact: true }),
      });
      await second.locator('input[name=name]').fill('Made-up Far Gym');
      await second.locator('input[name=address]').fill('1 Made-up Road, Salado, TX 76571');
      await second.getByRole('button', { name: 'Add the venue', exact: true }).click();
      const far = page
        .locator('section.admin-venue')
        .filter({ has: page.locator('h2', { hasText: 'Made-up Far Gym' }) });
      await far.waitFor();
      note(
        'a ZIP code is offered from an address ending in five digits',
        (await far.locator('input[name=postalCode]').first().inputValue()) === '76571',
      );
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      note('the venues page does not scroll sideways at 390', wide <= 390, String(wide));
    });
    await step('23 schools placed by a pasted list', async () => {
      await page.goto(placesAt);
      await page.getByLabel('The list').fill(pasted);
      await page.getByRole('button', { name: 'Save the list' }).click();
      await page.getByText('Saved 23 places.').waitFor();
    });
    await step("the first team's page", async () => {
      await page.goto(teamsAt);
      const href = await page.locator('main [data-team-row] a').first().getAttribute('href');
      teamName = (await page.locator('main [data-team-row] a').first().innerText()).trim();
      teamAt = `${origin}${href}?part=details`;
      const response = await page.goto(teamAt);
      note("the team's page answers the owner", response?.status() === 200);
      note(
        '"Where the team is" is there, marked staff only',
        (await section(page).locator('h2').textContent()) === 'Where the team is' &&
          (await section(page).locator('.ui-badge').textContent()) === 'Staff only',
        `${await section(page).locator('h2').textContent()} | ${await section(page).locator('.ui-badge').allTextContents()}`,
      );
    });
    await step('its home gym', async () => {
      await savePlace(page, async (form) => {
        await form.locator('input[name=where][value=gym]').check();
        await form.locator('select[name=homeVenueId]').selectOption({ label: 'Made-up Home Gym' });
      });
      await seesFound(page, 'home gym', 'Made-up Home Gym, ZIP code 76501');
      note('saved, said', (await section(page).innerText()).includes('Saved where'));
    });
    await step('a ZIP code', async () => {
      await savePlace(page, async (form) => {
        await form.locator('input[name=where][value=place]').check();
        await form.locator('input[name=place]').fill('76504');
      });
      await seesFound(page, 'a ZIP code', 'Found: 76504');
    });
    await step('a town with two choices', async () => {
      await savePlace(page, async (form) => {
        await form.locator('input[name=where][value=place]').check();
        await form.locator('input[name=place]').fill('Salado');
      });
      await placeForm(page).locator('input[name=place][aria-invalid=true]').waitFor();
      const said = await section(page).innerText();
      note(
        'the town of two is asked, naming both',
        said.includes('Salado, TX') && said.includes('Salado, AR'),
        said,
      );
      note(
        'what was typed is kept',
        (await placeForm(page).locator('input[name=place]').inputValue()) === 'Salado',
      );
      await savePlace(page, async (form) => {
        await form.locator('input[name=where][value=place]').check();
        await form.locator('input[name=place]').fill('Salado, TX');
      });
      await seesFound(page, 'a town picked', 'Found: Salado, TX');
      const problems = await accessibilityProblems(page);
      note('the page passes the accessibility checks', problems.length === 0, problems.join('; '));
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      note('the team page does not scroll sideways at 390', wide <= 390, String(wide));
      mkdirSync('test-results', { recursive: true });
      await section(page).screenshot({ path: 'test-results/team-place-390.png' });
      await page.goto(venuesAt);
      await page
        .locator('section.admin-venue')
        .filter({ has: page.locator('h2', { hasText: 'Made-up Home Gym' }) })
        .screenshot({ path: 'test-results/venue-zip-390.png' });
    });
    await step('No place yet for a team in a school (step 2.364, S-450)', async () => {
      await page.goto(teamAt);
      const cards = await placeForm(page)
        .locator('input[name=where]')
        .evaluateAll((all) => all.map((input) => input.getAttribute('value')));
      note(
        'a team in a school is offered four cards, No place yet the fourth',
        cards.join(',') === 'gym,place,school,none',
        cards.join(','),
      );
      await savePlace(page, async (form) => {
        await form.locator('input[name=where][value=none]').check();
      });
      // The save answers in place (scripts on): wait for the answer's own mark.
      await section(page).locator('[data-place-kept][data-found=no]').waitFor();
      note(
        'No place yet holds for it, whatever its school says',
        (await placeForm(page).locator('input[name=where][value=none]').isChecked()) &&
          (await section(page).locator('[data-place-kept][data-found=no]').count()) === 1,
        await section(page).innerText(),
      );
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      note('the team page does not scroll sideways at 390', wide <= 390, String(wide));
      await section(page).screenshot({ path: 'test-results/team-no-place-390.png' });
      await page.goto(placesAt);
      const needing = await page.locator('main .places-summary').innerText();
      const card = await page.locator('main [data-place-no-place]').allInnerTexts();
      note(
        'Where schools are names it as having no place',
        needing.includes(teamName) && card.some((line) => line.includes(teamName)),
        `${needing} | ${card.join(' | ')}`,
      );
      await page.goto(districtsAt);
      const left = await page.locator('main [data-travel="no-place"]').allInnerTexts();
      note(
        'the Districts trips leave it out, naming it',
        left.some((line) => line.includes(teamName)),
        left.join(' | ') || (await mainText(page)).slice(0, 600),
      );
      await page.goto(teamAt);
      await savePlace(page, async (form) => {
        await form.locator('input[name=where][value=school]').check();
      });
      await section(page)
        .locator('[data-place-kept][data-found=yes]', { hasText: 'Made-up School' })
        .waitFor();
      note(
        "set back to its school's place, it is found again",
        (await placeForm(page).locator('input[name=where][value=school]').isChecked()) &&
          (await section(page).locator('[data-place-kept][data-found=yes]').count()) === 1,
        await section(page).innerText(),
      );
      await page.goto(placesAt);
      note(
        'and Where schools are no longer names it',
        (await page.locator('main [data-place-no-place]').count()) === 0,
      );
    });
    await step('with scripts off: the form works', async () => {
      const off = await browser.newContext({
        viewport: phone,
        javaScriptEnabled: false,
        storageState: owner,
      });
      const plain = await off.newPage();
      plain.setDefaultTimeout(60_000);
      await plain.goto(teamAt);
      await savePlace(plain, async (form) => {
        await form.locator('input[name=where][value=place]').check();
        await form.locator('input[name=place]').fill('76502');
      });
      await seesFound(plain, 'with scripts off', 'Found: 76502');
      await off.close();
    });
    await context.close();
  }

  await step('a visitor is shown none of it', async () => {
    const context = await browser.newContext({ viewport: phone });
    const page = await context.newPage();
    await page.goto(teamAt === '' ? teamsAt : teamAt);
    const text = await page.locator('body').innerText();
    note(
      'a visitor sees no place',
      (await page.locator('#team-place').count()) === 0 &&
        !text.includes('Where the team is') &&
        !text.includes('Nearest'),
    );
    await context.close();
  });
  await step('a scorekeeper is shown none of it', async () => {
    const state = await signIn('Open Lakeside Hoops League as Sky Scorer');
    const context = await browser.newContext({ viewport: phone, storageState: state });
    const page = await context.newPage();
    const response = await page.goto(teamAt === '' ? teamsAt : teamAt);
    const text = await page.locator('body').innerText();
    note(
      'a scorekeeper is refused the team page',
      response?.status() === 403,
      String(response?.status()),
    );
    note(
      'a scorekeeper sees no place',
      (await page.locator('#team-place').count()) === 0 && !text.includes('Where the team is'),
    );
    await context.close();
  });
  await browser.close();
}
if (server !== null) server.child.kill();

if (failures.length > 0) {
  console.error(`Team place browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Team place browser test passed (${checked.length} checks).`);
