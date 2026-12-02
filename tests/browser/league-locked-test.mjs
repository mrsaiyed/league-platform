// Step 2.167 (U-9, R-26): a league that cannot be changed says so before you try, in a real
// browser at phone width, against the web app on its made-up stand-in (APP_ENV=test).
// Nothing leaves this computer; every team, game and person is made up. Builds the app
// first unless given --no-build.
//
// - The owner of the archived league (Old Meadow) opens Teams, Schedule and Games:
//   each says once, under the banner, "This league is archived, so nothing here can be
//   changed.", and offers no form that changes anything (no "Add a team"); a form that
//   only picks what is shown (method get, a round, a season) stays.
// - League settings → Privacy: switching names to Hidden (it shows less, R-26) is saved.
// - The owner of the suspended league (Closed Gate): "has been taken down", and the
//   banner's promise of an export leads to League settings → Export, which opens (S-277).
// - A league with a current season, archived and then suspended (north-valley, by
//   LOCAL_LOCKED_LEAGUE, step 2.167 fix 2): Teams, Schedule, Games, People, Settings,
//   Venues and Divisions each say the sentence and offer no form that would be refused
//   ("Add a team" is absent, where a live league's Teams has it and no sentence).
// - A refused change posted directly (names shown in full again, by the form that saved
//   Hidden) answers in the league's state's words, never "You are not allowed to do that.".
// - Names switched to Hidden are saved with scripts off too.
// - Locked, People offers no "Add a person", and a person's page no "Put on a team".
// - No page the owner opened answers "You are not allowed to do that.".
// - Accessibility checks (T-186) and no sideways scrolling at phone width (A-2).
// Pictures go to the lane's .local/ (never committed) when LOCKED_PICTURES names a folder.
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  settingAnswer,
  startNext,
  waitFor,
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
    failures.push(`${name}: ${String(error?.message ?? error).split('\n')[0]}`);
  }
};

const league = 'old-meadow';
const lockedLine =
  'This league is archived, so nothing here can be changed until it is un-archived.';
const suspended = 'closed-gate';
const downLine = 'This league has been taken down, so nothing here can be changed.';
const withSeason = 'north-valley';
const live = 'harbor-city';
const notAllowed = 'You are not allowed to do that.';
const phone = { width: 390, height: 844 };
const pictures = process.env.LOCKED_PICTURES;

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

let server;
let browser;
let origin = '';

/** Starts the server with north-valley put in `lock` (LOCAL_LOCKED_LEAGUE); the old one stops. */
async function serve(lock) {
  server?.child.kill();
  origin = `http://localhost:${await freePort()}`;
  server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    LOCAL_LOCKED_LEAGUE: `${withSeason}:${lock}`,
  });
  await waitFor(`${origin}/`, server);
}

if (built) {
  await step('starting the server and the browser', async () => {
    await serve('archived');
    browser = await launch();
  });
}

/** One admin page of the archived league: the sentence once, no form in its content. */
async function lockedPage(page, path, name, line = lockedLine, kept = '') {
  const answer = await page.goto(`${origin}${path}`);
  note(`${name}: the page opens`, answer?.status() === 200, String(answer?.status()));
  const lines = page.locator('[data-league-locked]');
  note(
    `${name}: the sentence is said once`,
    (await lines.count()) === 1,
    String(await lines.count()),
  );
  const said = (await lines.first().innerText()).trim();
  note(`${name}: it says why nothing can be changed`, said === line, said);
  note(
    `${name}: the sentence is under the banner, before the page's own content`,
    await page.evaluate(() => {
      const line = document.querySelector('[data-league-locked]');
      const main = document.querySelector('#content main');
      return (
        line !== null &&
        main !== null &&
        (line.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      );
    }),
  );
  const forms = await page
    .locator(`#content main form:not([method="get"])${kept}`)
    .evaluateAll((all) =>
      all.map((form) => form.getAttribute('data-form') ?? form.outerHTML.slice(0, 120)),
    );
  note(`${name}: no form is offered`, forms.length === 0, forms.join(' | '));
  const text = await page.locator('body').innerText();
  note(`${name}: nothing says "${notAllowed}"`, !text.includes(notAllowed));
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  note(`${name}: no sideways scrolling at 390`, wide <= phone.width, String(wide));
  const problems = await accessibilityProblems(page);
  note(`${name}: accessibility checks`, problems.length === 0, problems.join('; '));
  if (pictures !== undefined) {
    await page.screenshot({ path: `${pictures}/locked-${name.toLowerCase()}.png` });
  }
}

/** The address of the first person's page on the People list now open, if any. */
async function firstPerson(page) {
  const links = await page
    .locator('#content main a')
    .evaluateAll((all) => all.map((link) => link.getAttribute('href') ?? ''));
  return links.find((href) => /\/admin\/people\/[^/?#]+$/.test(href));
}

if (browser) {
  await step('the owner of the archived league, page by page', async () => {
    const context = await browser.newContext({ viewport: phone });
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    try {
      await lockedPage(page, `/${league}/admin/teams`, 'Teams');
      note(
        'Teams: no "Add a team"',
        (await page.getByText('Add a team', { exact: true }).count()) === 0,
      );
      note(
        'Teams: no "Start a new season" either',
        (await page.getByText('Start a new season', { exact: true }).count()) === 0,
      );
      await lockedPage(page, `/${league}/admin/schedule`, 'Schedule');
      await lockedPage(page, `/${league}/admin/games`, 'Games');

      // Names: Hidden shows less, so it still works in an archived league (R-26).
      const names = 'section[data-setting="privacy.publicNames"]';
      await page.goto(`${origin}/${league}/admin/settings?section=privacy&setting=public-names`);
      const said = (await page.locator('[data-league-locked]').first().innerText()).trim();
      note('Settings: the sentence is said', said === lockedLine, said);
      await page.locator(`${names} input[type=radio][value="hidden"]`).check();
      const answer = await settingAnswer(
        page,
        names,
        page.locator(`${names} button[type=submit]`).first(),
      );
      note('Settings: names switched to Hidden are saved', answer.saved, answer.text);
      note('Settings: nothing says "not allowed"', !answer.text.includes(notAllowed), answer.text);
      await page.goto(`${origin}/${league}/admin/settings?section=privacy&setting=public-names`);
      note(
        'Settings: Hidden is what is kept',
        await page.locator(`${names} input[type=radio][value="hidden"]`).isChecked(),
      );
      if (pictures !== undefined) {
        await page.screenshot({ path: `${pictures}/locked-settings.png` });
      }
    } finally {
      await context.close();
    }
  });

  /** Every admin page of north-valley, locked: the sentence, no form that would be refused. */
  const everyPage = async (page, line, label) => {
    const at = `/${withSeason}/admin`;
    await lockedPage(page, `${at}/teams`, `${label} Teams`, line);
    note(
      `${label} Teams: no "Add a team" (the season is current)`,
      (await page.getByText('Add a team', { exact: true }).count()) === 0,
    );
    await lockedPage(page, `${at}/schedule`, `${label} Schedule`, line);
    await lockedPage(page, `${at}/games`, `${label} Games`, line);
    // A search only reads; it is never refused.
    await lockedPage(page, `${at}/people`, `${label} People`, line, ':not([role="search"])');
    note(
      `${label} People: no "Add a person" (its form is not drawn)`,
      (await page.getByText('Add a person', { exact: true }).count()) === 0,
    );
    // One person's page: the season has teams, but no "Put on a team" (teams refuse it).
    const person = await firstPerson(page);
    note(`${label} People: a person is listed`, person !== undefined);
    if (person !== undefined) {
      const answer = await page.goto(`${origin}${person}`);
      note(`${label} a person: the page opens`, answer?.status() === 200, String(answer?.status()));
      note(
        `${label} a person: no "Put on a team"`,
        (await page.locator('form[data-add-to-team]').count()) === 0,
      );
    }
    // Settings keeps only the forms that show less (R-26) and Export, nothing else.
    await lockedPage(
      page,
      `${at}/settings`,
      `${label} Settings`,
      line,
      ':not([data-form="prepare-export"]):not([data-form="unarchive"])',
    );
    await lockedPage(page, `${at}/schedule/venues`, `${label} Venues`, line);
    await lockedPage(page, `${at}/season/divisions`, `${label} Divisions`, line);
  };

  await step('a live league offers what a locked one hides, and says nothing', async () => {
    const context = await browser.newContext({ viewport: phone });
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    try {
      await page.goto(`${origin}/${live}/admin/teams`);
      note(
        'live Teams: no sentence',
        (await page.locator('[data-league-locked]').count()) === 0,
        String(await page.locator('[data-league-locked]').count()),
      );
      note(
        'live Teams: "Add a team" is offered',
        (await page.getByText('Add a team', { exact: true }).count()) > 0,
      );
    } finally {
      await context.close();
    }
  });

  await step('an archived league with a current season, page by page', async () => {
    const context = await browser.newContext({ viewport: phone });
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    try {
      await everyPage(page, lockedLine, 'Archived');
    } finally {
      await context.close();
    }
  });

  await step('names: Hidden saved with scripts off; full names again refused', async () => {
    const names = 'section[data-setting="privacy.publicNames"]';
    const address = `${origin}/${withSeason}/admin/settings?section=privacy&setting=public-names`;
    const off = await browser.newContext({ viewport: phone, javaScriptEnabled: false });
    await off.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await off.newPage();
    page.setDefaultTimeout(30_000);
    try {
      await page.goto(address);
      await page.locator(`${names} input[type=radio][value="hidden"]`).check();
      const answer = await settingAnswer(
        page,
        names,
        page.locator(`${names} button[type=submit]`).first(),
      );
      note('scripts off: names switched to Hidden are saved', answer.saved, answer.text);
      await page.goto(address);
      note(
        'scripts off: Hidden is what is kept',
        await page.locator(`${names} input[type=radio][value="hidden"]`).isChecked(),
      );
    } finally {
      await off.close();
    }
    // The same form posted with names in full again: it shows more, so it is refused,
    // in the league's state's words (an old page, or a form changed by hand).
    const on = await browser.newContext({ viewport: phone });
    await on.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const again = await on.newPage();
    again.setDefaultTimeout(30_000);
    try {
      await again.goto(address);
      const radio = again.locator(`${names} input[type=radio]`).first();
      await radio.evaluate((input) => {
        input.removeAttribute('disabled');
        input.value = 'fullName';
        input.checked = true;
      });
      const answer = await settingAnswer(
        again,
        names,
        again.locator(`${names} button[type=submit]`).first(),
      );
      note('names in full again: refused', !answer.saved, answer.text);
      note('names in full again: said by the state', answer.text.includes(lockedLine), answer.text);
      note('names in full again: never "not allowed"', !answer.text.includes(notAllowed));
    } finally {
      await on.close();
    }
  });

  await step('the owner of the suspended league: the sentence, and the export', async () => {
    const context = await browser.newContext({ viewport: phone });
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    try {
      await lockedPage(page, `/${suspended}/admin/teams`, 'Suspended Teams', downLine);
      // The banner promises an export (S-277): it leads to it, and it is there.
      const link = page.locator('.staff-status-band a');
      note(
        'the banner names the export',
        (await link.innerText()).trim() === 'Export it in League settings',
      );
      const href = await link.getAttribute('href');
      note(
        'it leads to League settings → Export',
        href === `/${suspended}/admin/settings/export`,
        String(href),
      );
      const answer = await page.goto(`${origin}${href}`);
      note('the export page opens', answer?.status() === 200, String(answer?.status()));
      note(
        'it offers "Prepare export"',
        (await page.locator('form[data-form="prepare-export"]').count()) === 1,
      );
      if (pictures !== undefined) {
        await page.goto(`${origin}/${suspended}/admin/teams`);
        await page.screenshot({ path: `${pictures}/locked-suspended.png` });
      }
    } finally {
      await context.close();
    }
  });

  await step('a suspended league with a current season, page by page', async () => {
    await serve('suspended');
    const context = await browser.newContext({ viewport: phone });
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    try {
      await everyPage(page, downLine, 'Suspended');
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

console.log(`league-locked: ${checked.length} checks`);
if (failures.length > 0) {
  console.error(failures.map((failure) => `FAILED ${failure}`).join('\n'));
  process.exit(1);
}
console.log('league-locked: every check passed');
