// Step 2.290's Done test (S-285): "Sport" on the set-up's first screen. The made-up league
// Still Waters starts not set up (LOCAL_NOT_SET_UP); its owner chooses Soccer with the
// adult kind, and Season settings then show final score only (no game format and no
// statistics to set), ties on and 3-1-0 points.
// Harbor City chooses "Another sport" with no name (refused on the same screen, the choice
// kept), then "Cricket" (its decided games: asked first, the sport carried through "Use
// these settings"), and the first screen shows the typed name kept. With scripts off
// at 390 wide. Pages are found by their own marks; no check passes on a timeout.
import {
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
const limit = { timeout: 60_000 };
const soccer = 'still-waters';
const other = 'harbor-city';
const setupAt = (league) => `${origin}/${league}/admin/settings/setup?step=type`;
const seasonAt = (league, section) => `${origin}/${league}/admin/season?section=${section}`;

if (built) {
  server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    LOCAL_NOT_SET_UP: `${soccer},${other}`,
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server, [
      { address: `/${soccer}/admin`, cookie: 'srl_session=local-owner-token' },
    ]);
    browser = await launch();
  });
}

const signedIn = async () => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  return page;
};
const tap = async (page, locator) => {
  await Promise.all([page.waitForEvent('load', limit), locator.click(limit)]);
};
const screenOf = (page) =>
  page.locator('form.league-setup-form').first().getAttribute('data-setup-step', limit);
const sportBox = (page) => page.locator('[data-setup-sport] select[name="sport"]');
const nameBox = (page) => page.locator('[data-setup-sport] input[name="sportName"]');
const mainText = async (page) =>
  (await page.locator('main').first().innerText(limit)).replace(/\s+/g, ' ');

if (browser !== undefined) {
  const page = await signedIn();
  await step('a soccer league', async () => {
    await page.goto(setupAt(soccer), limit);
    note(
      'soccer: Sport starts at basketball',
      (await sportBox(page).inputValue(limit)) === 'basketball',
    );
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    note('390 wide: the first screen fits', wide);
    await sportBox(page).selectOption('soccer', limit);
    await page.locator('[data-choice="recreational"] input').check(limit);
    await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
    note('soccer: saved and on to the next screen', (await screenOf(page)) === 'place');
    await page.goto(seasonAt(soccer, 'scoring'), limit);
    const scoring = await mainText(page);
    // A sport with no tracker keeps the final score only (step 2.291): the season's
    // Scoring and stats section is there, with no game format and no statistics to set.
    const scoringParts = await page.locator('[data-part="game"], [data-part="recording"]').count();
    note(
      'soccer: final score only: Scoring and stats has no game format or statistics',
      scoring.includes('Scoring and stats') && scoring.includes('Season:') && scoringParts === 0,
      `${scoringParts} parts: ${scoring.slice(0, 400)}`,
    );
    await page.goto(seasonAt(soccer, 'standings'), limit);
    const standings = await mainText(page);
    note(
      'soccer: ranked by points, 3 for a win, 1 for a tie, 0 for a loss',
      /Points: 3 for a win, 1 for a tie, 0 for a loss/i.test(standings),
      standings.slice(0, 600),
    );
    note('soccer: ties allowed', /Ties\s+Allowed/i.test(standings), standings.slice(0, 600));
    await page.goto(setupAt(soccer), limit);
    note('soccer: Sport now reads soccer', (await sportBox(page).inputValue(limit)) === 'soccer');
  });
  await step('another sport, typed', async () => {
    await page.goto(setupAt(other), limit);
    await sportBox(page).selectOption('other', limit);
    await page.locator('[data-choice="own"] input').check(limit);
    await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
    note('other: with no name, the same screen', (await screenOf(page)) === 'type');
    note('other: the choice is kept', (await sportBox(page).inputValue(limit)) === 'other');
    await page.locator('[data-choice="own"] input').check(limit);
    await nameBox(page).fill('Cricket', limit);
    await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
    // Harbor City has decided games: the screen shows what would change, and the sport
    // goes with "Use these settings".
    note(
      'other: asks first (decided games)',
      (await page.locator('[data-setup-ask]').count()) === 1,
    );
    await tap(page, page.getByRole('button', { name: 'Use these settings', exact: true }));
    note('other: saved and on to the next screen', (await screenOf(page)) === 'place');
    await page.goto(setupAt(other), limit);
    note('other: Sport reads another sport', (await sportBox(page).inputValue(limit)) === 'other');
    note('other: the typed name is kept', (await nameBox(page).inputValue(limit)) === 'Cricket');
  });
  await page.context().close();
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`League sport browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`League sport browser check passed: ${checked.length} checks in a real browser.`);
