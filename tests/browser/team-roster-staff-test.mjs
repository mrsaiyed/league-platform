// Step 2.219 (S-259): a league's admin keeps one team's roster to its staff, in a real
// browser at phone width, on the web app's made-up stand-in (APP_ENV=test). Nothing leaves
// this computer.
// - With scripts off, the owner chooses "The team's staff, the league's admins and whoever scores its games" under
//   "Roster on the public site" on the Falcons' admin page and saves: "Saved" is said there,
//   the choice stays chosen, and the admin page still lists the team's people.
// - Signed out, the Falcons' team page says "This team's roster is not shared on the site."
//   (never "No roster is listed", never an empty table), and neither the page as drawn nor
//   the page as sent (its HTML and the data in it) holds any of the names or the
//   `jerseyNumber` of the people it listed before; a game page of theirs, whose box score
//   named them before, names none of them now and says the roster is not shared.
// - With scripts on, the owner puts it back to "Shown on the public site": the team page
//   lists the same people again, so the checks above were not passing on an empty page.
// `--no-build` serves the build already here. Pictures go to `.local/` of this folder.
import { mkdirSync } from 'node:fs';
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
  worldAtNoon,
  openTeamPart,
} from './web-browser-kit.mjs';

const failures = [];
const checked = [];
const note = (label, ok, detail = '') => {
  checked.push(label);
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};

let built = true;
if (!process.argv.includes('--no-build')) {
  built = await buildNext();
  if (!built) failures.push('next build failed or took over 10 minutes');
}
const phone = { width: 390, height: 844 };
const pictures = new URL('../../.local/pictures-2.219/', import.meta.url);
const teamPath = '/north-valley/teams/falcons';
// The same Falcons last season (a completed one, tied by lineage): the setting is the
// lineage's, saved on every season of it (S-259, fix 5 of step 2.219).
const earlierPath = `${teamPath}?season=spring-2026`;
const notShared = "This team's roster is not shared on the site.";
const staffOnly = "The team's staff, the league's admins and whoever scores its games";

/** The roster's names and numbers as a signed-out visitor's page draws them. */
async function rosterOf(page) {
  const rows = page.locator('main table tbody tr', { has: page.locator('th[scope=row]') });
  const names = (await rows.locator('th[scope=row]').allInnerTexts()).map((x) => x.trim());
  // A former player's line reads "Pat Gorski (left Oct 2, 2026)": the name is what counts.
  const bare = names.map((name) => name.replace(/\s*\(.*\)$/, '').trim());
  return [...new Set(bare)].filter(
    (name) => name !== '' && name !== 'Name not shown' && name !== 'A player',
  );
}

/** The page exactly as the server sends it to someone signed out. */
async function sentAs(visitor, origin, path) {
  const answer = await visitor.request.get(`${origin}${path}`);
  return answer.text();
}

/** Each way a name can be written in what is sent: as text, in JSON, in escaped JSON. */
const writings = (name) => [
  name,
  JSON.stringify(name).slice(1, -1),
  name.replaceAll("'", '&#x27;'),
];

async function setRoster(browser, origin, scripts, choice) {
  const how = scripts ? 'scripts on' : 'scripts off';
  const context = await browser.newContext({ javaScriptEnabled: scripts, viewport: phone });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  try {
    await page.goto(`${origin}/north-valley/admin/teams`);
    const link = page.locator('[data-team-row] .staff-row-link', { hasText: /^Falcons$/ });
    await Promise.all([page.waitForURL(/\/admin\/teams\/[0-9a-f-]{36}/), link.first().click()]);
    // Who sees the roster is in "Who sees the numbers" (step 2.184).
    await openTeamPart(page, 'numbers');
    const form = page.locator('form[data-form=team-roster-shown]');
    note(`${how}: the team's page offers "Roster on the public site"`, (await form.count()) === 1);
    const select = form.locator('select[name=rosterVisibility]');
    const value = choice === 'staff' ? 'staff' : 'shown';
    await select.selectOption(value);
    const button = form.getByRole('button', { name: 'Save who sees the roster' });
    if (scripts) {
      await button.click();
    } else {
      await Promise.all([page.waitForLoadState('load'), button.click()]);
    }
    const saved = page.getByText('Saved: who sees the roster of Falcons.');
    await saved.waitFor();
    note(`${how}: "Saved" is said beside the setting`, await saved.isVisible());
    await page.reload();
    const after = page.locator('form[data-form=team-roster-shown] select[name=rosterVisibility]');
    note(`${how}: the choice is kept`, (await after.inputValue()) === value);
    const chosen = await after.locator('option:checked').innerText();
    note(
      `${how}: the choice reads as words`,
      chosen === (value === 'staff' ? staffOnly : 'Shown on the public site'),
      chosen,
    );
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    note(`${how}: no sideways scrolling on the admin page`, wide <= phone.width, String(wide));
    const found = await accessibilityProblems(page);
    note(
      `${how}: the admin page passes the accessibility checks`,
      found.length === 0,
      String(found),
    );
    if (scripts) {
      mkdirSync(pictures, { recursive: true });
      await page
        .locator('form[data-form=team-roster-shown]')
        .screenshot({ path: new URL('admin-roster-setting.png', pictures).pathname });
    }
    await openTeamPart(page, 'roster');
    return await page.locator('.admin-roster .admin-roster-name').allInnerTexts();
  } finally {
    await context.close();
  }
}

async function visitorChecks(browser, origin, before) {
  const visitor = await browser.newContext({ viewport: phone });
  const page = await visitor.newPage();
  page.setDefaultTimeout(60_000);
  try {
    await page.goto(`${origin}${teamPath}`);
    const main = page.locator('main');
    const words = await main.innerText();
    note('signed out: the team page says the roster is not shared', words.includes(notShared));
    note('signed out: never "No roster is listed"', !/No roster is listed/.test(words));
    note('signed out: never "No one is on this team"', !/No one is on this team/i.test(words));
    note('signed out: no roster table', (await rosterOf(page)).length === 0);
    const drawn = await page.content();
    const sent = await sentAs(visitor, origin, teamPath);
    for (const name of before.names) {
      const leaks = writings(name).filter((w) => drawn.includes(w) || sent.includes(w));
      note(`signed out: the team page holds nothing of ${name}`, leaks.length === 0, String(leaks));
    }
    note(
      'signed out: the team page as sent holds no shirt number field',
      !/jerseyNumber|\\?"jersey\\?":/.test(sent),
    );
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    note('signed out: no sideways scrolling', wide <= phone.width, String(wide));
    await page.screenshot({ path: new URL('team-page-not-shared.png', pictures).pathname });

    // Last season's Falcons: withheld too, by this season's setting.
    await page.goto(`${origin}${earlierPath}`);
    const earlierWords = await page.locator('main').innerText();
    note(
      "signed out: last season's team page says the roster is not shared",
      earlierWords.includes(notShared),
    );
    note(
      "signed out: last season's team page has no roster table",
      (await rosterOf(page)).length === 0,
    );
    const earlierDrawn = await page.content();
    const earlierSent = await sentAs(visitor, origin, earlierPath);
    for (const name of before.earlierNames) {
      const leaks = writings(name).filter(
        (w) => earlierDrawn.includes(w) || earlierSent.includes(w),
      );
      note(
        `signed out: last season's team page holds nothing of ${name}`,
        leaks.length === 0,
        String(leaks),
      );
    }

    // The game whose box score named them before.
    const game = await sentAs(visitor, origin, before.game);
    for (const name of before.gameNames) {
      const leaks = writings(name).filter((w) => game.includes(w));
      note(`signed out: the game page holds nothing of ${name}`, leaks.length === 0, String(leaks));
    }
    await page.goto(`${origin}${before.game}`);
    const gameWords = await page.locator('main').innerText();
    note(
      "signed out: the game page's box score says the roster is not shared",
      gameWords.includes("This team's roster is not shared on the site: only its total is shown."),
    );
    await page.screenshot({ path: new URL('game-page-not-shared.png', pictures).pathname });
  } finally {
    await visitor.close();
  }
}

/** What a signed-out visitor sees of the Falcons while the roster is shown. */
async function shownNow(browser, origin) {
  const visitor = await browser.newContext({ viewport: phone });
  const page = await visitor.newPage();
  page.setDefaultTimeout(60_000);
  try {
    await page.goto(`${origin}${teamPath}`);
    const names = await rosterOf(page);
    const sent = await sentAs(visitor, origin, teamPath);
    const games = await page
      .locator('main a[href*="/north-valley/games/"]')
      .evaluateAll((links) => [...new Set(links.map((a) => new URL(a.href).pathname))]);
    await page.goto(`${origin}${earlierPath}`);
    const earlierNames = await rosterOf(page);
    // The first of their games whose box score names one of them.
    for (const game of games) {
      const html = await sentAs(visitor, origin, game);
      const gameNames = names.filter((name) => html.includes(name));
      if (gameNames.length > 0) return { names, sent, game, gameNames, earlierNames };
    }
    return { names, sent, game: '', gameNames: [], earlierNames };
  } finally {
    await visitor.close();
  }
}

if (built) {
  const origin = `http://localhost:${await freePort()}`;
  const server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    LOCAL_NOW: worldAtNoon(),
  });
  let browser;
  try {
    await waitFor(`${origin}/`, server);
    browser = await launch();
    const before = await shownNow(browser, origin);
    note('before: the team page lists people', before.names.length > 0, String(before.names));
    note('before: one of their games names them', before.gameNames.length > 0, before.game);
    note(
      "before: last season's team page lists people",
      before.earlierNames.length > 0,
      String(before.earlierNames),
    );
    const adminNames = await setRoster(browser, origin, false, 'staff');
    note(
      'scripts off: the admin page still lists the team people',
      // Those on the team now; one who left is under "Left the team" there.
      adminNames.length >= 3 &&
        adminNames.every(
          (line) => before.names.some((name) => line.includes(name)) || /removed/.test(line),
        ),
      `${before.names} / ${adminNames}`,
    );
    await visitorChecks(browser, origin, before);
    await setRoster(browser, origin, true, 'shown');
    const again = await shownNow(browser, origin);
    note(
      'shown again: the team page lists the same people',
      JSON.stringify(again.names) === JSON.stringify(before.names),
      String(again.names),
    );
    note(
      "shown again: last season's team page lists the same people",
      JSON.stringify(again.earlierNames) === JSON.stringify(before.earlierNames),
      String(again.earlierNames),
    );
  } catch (error) {
    failures.push(whatWentWrong(error));
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`Team-roster-staff browser test failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Team-roster-staff browser test passed: ${checked.length} checks in a real browser.`);
