// Step 2.282: a season's awards, in a real browser at 390 wide, on the made-up database with
// a made-up export brought in at start (LOCAL_SOURCE_EXPORT, step 2.260; every name
// invented, T-201). The export's current season has two weeks of awards (a player, a team, a
// name nobody has) and its past season none. Its owner (the league is a draft only they see):
// - the home of the current season shows "Awards", and the past season's home does not (the
//   link only when something is there); the awards page lists Week 2 before Week 1, the
//   player by name, the team, and the kept name (an adults' league showing full names, the
//   one place a kept name is shown publicly, T-921); it fits 390 wide and passes the
//   accessibility checks, scripts on and off;
// - League settings → Awards lists the awards, each with a Rename box, and the kept name;
//   a rename with scripts on and one with scripts off are saved and show on the awards page;
// - a rename to an attacker's text is saved and drawn as text, nothing of it run (2.299);
// - "Awards page" (site.awards) switched off: the home has no "Awards" and the page is not
//   found; switched on again, both are back;
// - last (it changes the league for good): the current season's Lakeside Owls, whose matched
//   player Cy Invented holds Week 1's award, kept to their staff, and the league made a youth
//   one: the awards page says "Name not shown" in his place, and neither it, its page data,
//   nor the season's home shows his name or his initials, even to the owner.
// Step 2.305 (season awards): the export's current season also has its Championship
// (Lakeside Owls, captain Cy Invented), Most Valuable Player and Scoring Leader, which land as
// season awards on no week; the awards page lists "Season awards" under the weeks, with the
// champion card (the team, its roster, "(captain)"); in League settings → Awards the owner
// gives a Playoffs MVP by hand (scripts on) and adds an award and gives it (scripts off),
// and an "Add an award" name typed with an attacker's text is drawn as text; in the youth
// case the champion card says the roster is not shared and nothing names him.
// Builds the app first unless given --no-build. Pictures go to `.local/` (never committed).
import fs from 'node:fs';
import path from 'node:path';
import {
  accessibilityProblems,
  answerNameScreen,
  buildNext,
  freePort,
  launch,
  settingAnswer,
  startNext,
  waitFor,
  openTeamPart,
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
    failures.push(
      `${name}: ${String(error?.message ?? error)
        .split('\n')
        .slice(0, 4)
        .join(' | ')}`,
    );
  }
};

const phone = { width: 390, height: 844 };
const picture = (name) => `.local/2.282-${name}.png`;
const slug = 'practice-transfer';
const awardsSwitch = 'section[data-setting="site.awards"]';

// The made-up export, in the source's single-file shape (`{ tables: {...} }`).
const D = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [S1, S2] = [D(1), D(2)];
const [T1, T2, T3, T4] = [D(11), D(12), D(13), D(14)];
const [P1, P2, P3, P4] = [D(31), D(32), D(33), D(34)];
const team = (id, franchise, season, name, order, captain = null) => ({
  id,
  franchise_id: franchise,
  captain,
  season_id: season,
  name,
  conference: 'North',
  sort_order: order,
});
const game = (id, season, week, home, away, day, scores) => ({
  id,
  season_id: season,
  week,
  game_index: 1,
  home_team_id: home,
  away_team_id: away,
  scheduled_at: `${day}T18:00:00+00:00`,
  forfeit_team_id: null,
  status: 'final',
  clock_running: false,
  home_score: scores[0],
  away_score: scores[1],
});
const madeUpExport = {
  tables: {
    seasons: [
      { id: S1, slug: 'fall2025', label: 'Fall 2025', is_current: false, created_at: 'x' },
      { id: S2, slug: 'fall2026', label: 'Fall 2026', is_current: true, created_at: 'x' },
    ],
    people: [P1, P2, P3, P4].map((id) => ({ id: `person-${id}` })),
    franchises: [{ id: D(21) }, { id: D(22) }],
    teams: [
      team(T1, D(21), S1, 'Lakeside Owls', 1),
      team(T2, D(22), S1, 'Hilltop Foxes', 2),
      team(T3, D(21), S2, 'Lakeside Owls', 1, 'Cy Invented'),
      team(T4, D(22), S2, 'Hilltop Foxes', 2),
    ],
    players: [
      { id: P1, season_id: S1, name: 'Ada Test', jersey_number: 4, person_id: `person-${P1}` },
      { id: P2, season_id: S1, name: 'Bo Sample', jersey_number: 7, person_id: `person-${P2}` },
      { id: P3, season_id: S2, name: 'Cy Invented', jersey_number: 9, person_id: `person-${P3}` },
      { id: P4, season_id: S2, name: 'Di Madeup', jersey_number: 2, person_id: `person-${P4}` },
    ],
    rosters: [
      { player_id: P1, team_id: T1, sort_order: 1 },
      { player_id: P2, team_id: T2, sort_order: 1 },
      { player_id: P3, team_id: T3, sort_order: 1 },
      { player_id: P4, team_id: T4, sort_order: 1 },
    ],
    games: [
      game(D(41), S1, 1, T1, T2, '2025-10-04', [40, 31]),
      game(D(42), S2, 1, T3, T4, '2026-10-03', [55, 52]),
      game(D(43), S2, 2, T4, T3, '2026-10-10', [44, 47]),
    ],
    stat_definitions: [
      { id: D(51), name: 'Points', slug: 'points', unit: null, sort_order: 1, scope: 'player' },
    ],
    game_stat_values: [
      { game_id: D(42), player_id: P3, stat_definition_id: D(51), value: 30, team_id: T3 },
    ],
    // The current season's two weeks: a player, a team, a name nobody has; then a player.
    // Week 2's row also holds the season's own three (step 2.305): they land on no week.
    awards: [
      {
        id: D(61),
        season_id: S2,
        week: 1,
        akhlaq: 'Cy Invented',
        motm1: 'Lakeside Owls',
        motm2: 'Nobody Known',
      },
      {
        id: D(62),
        season_id: S2,
        week: 2,
        akhlaq: 'Di Madeup',
        champ: 'Lakeside Owls',
        mvp: 'Cy Invented',
        scoring: 'Di Madeup',
      },
    ],
  },
};
fs.mkdirSync('.local', { recursive: true });
const exportFile = path.resolve('.local/2.282-made-up-export.json');
fs.writeFileSync(exportFile, JSON.stringify(madeUpExport));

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
    LOCAL_SOURCE_EXPORT: exportFile,
    PUBLIC_BASE_URL: origin,
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

const home = `${origin}/${slug}`;
const awardsPage = `${origin}/${slug}/awards`;
const settingsAwards = `${origin}/${slug}/admin/settings?section=league&setting=awards`;
const wideness = (page) => page.evaluate(() => document.documentElement.scrollWidth);
const awardsLink = (page) =>
  page.locator('main').getByRole('link', { name: 'Awards', exact: true });
const awardsPanel = (page) => page.locator('section.settings-awards');
// Each award's rename form (not "Add an award", not an award's Remove).
const renameForms = (page) =>
  awardsPanel(page).locator(
    'form[data-form^="award-type-"]:not([data-form="award-type-add"]):not([data-form^="award-type-remove-"])',
  );

/** The owner's context, signed in through "Be a made-up person", at phone width. */
let ownerState;
async function owner(javaScriptEnabled = true) {
  const context = await browser.newContext({
    viewport: phone,
    javaScriptEnabled,
    ...(ownerState === undefined ? {} : { storageState: ownerState }),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return { context, page };
}

/** The awards page's weeks, each as "Week n: its text". */
async function weeksOf(page) {
  return page
    .locator('[data-award-week]')
    .evaluateAll((weeks) => weeks.map((w) => w.textContent ?? ''));
}

/** Checks the awards page as drawn now: weeks newest first, every winner, the fit. */
async function checkAwardsPage(page, label, typeName) {
  const answer = await page.goto(awardsPage);
  note(`${label}: the awards page answers 200`, answer?.status() === 200, String(answer?.status()));
  const weeks = await weeksOf(page);
  note(
    `${label}: two weeks, Week 2 first`,
    weeks.length === 2 && weeks[0].includes('Week 2') && weeks[1].includes('Week 1'),
    JSON.stringify(weeks),
  );
  note(`${label}: week 2 names its player`, (weeks[0] ?? '').includes('Di Madeup'), weeks[0] ?? '');
  const first = weeks[1] ?? '';
  note(
    `${label}: week 1 names the player, the team and the kept name (an adults' league in full names)`,
    first.includes('Cy Invented') &&
      first.includes('Lakeside Owls') &&
      first.includes('Nobody Known'),
    first,
  );
  note(
    `${label}: the kept name is drawn as a kept name`,
    (await page.locator('[data-winner="note"]').count()) === 1,
  );
  // The season's own awards (step 2.305), under the weeks, and the champion card.
  const season = page.locator('[data-awards="season"]');
  // The text as sent, not as drawn: the heading's style draws it in capitals (stage 1's look).
  const seasonText = (await season.count()) === 1 ? ((await season.textContent()) ?? '') : '';
  note(
    `${label}: "Season awards" lists the Championship, the MVP and the Scoring Leader`,
    ['Season awards', 'Championship', 'Most Valuable Player', 'Cy Invented', 'Scoring Leader']
      .concat(['Di Madeup'])
      .every((word) => seasonText.includes(word)),
    seasonText,
  );
  const order = await page.evaluate(() => {
    const weeks = document.querySelector('[data-awards="weeks"]');
    const own = document.querySelector('[data-awards="season"]');
    return weeks !== null && own !== null
      ? Boolean(weeks.compareDocumentPosition(own) & Node.DOCUMENT_POSITION_FOLLOWING)
      : false;
  });
  note(`${label}: the season awards come under the weekly ones`, order);
  // The season awards' own card: the starting Awards has no champion card block of its own
  // (2.315), so the Championship shows once.
  const card = page.locator('[data-awards="season"] [data-champion-card]');
  const plate = page.locator('[data-champion-plate]');
  note(
    `${label}: the Championship shows once (no champion card block above the season awards)`,
    (await plate.count()) === 0 && (await page.locator('[data-champion-card]').count()) === 1,
  );
  const cardText = (await card.count()) === 1 ? await card.innerText() : '';
  note(
    `${label}: one champion card, the Owls with their roster and the captain marked`,
    cardText.includes('Lakeside Owls') &&
      cardText.includes('Cy Invented') &&
      (await card.locator('[data-captain]').count()) === 1 &&
      cardText.includes('(captain)'),
    cardText,
  );
  if (typeName !== undefined) {
    // The text as sent, not as drawn: the award's title is drawn in capitals (step 2.316).
    const text = (await page.locator('[data-awards="weeks"]').textContent()) ?? '';
    note(`${label}: the renamed award shows as "${typeName}"`, text.includes(typeName), text);
  }
  const wide = await wideness(page);
  note(`${label}: the page fits 390 wide`, wide <= phone.width, String(wide));
  const problems = await accessibilityProblems(page);
  note(
    `${label}: the page passes the accessibility checks`,
    problems.length === 0,
    problems.join('; '),
  );
}

/** Renames the weekly award now called `from` in League settings → Awards, waits for its
 * "Saved", reads it back. */
let weeklyName = 'Akhlaq';
async function rename(page, name, from = weeklyName) {
  await page.goto(settingsAwards);
  const names = await renameForms(page)
    .locator('input[name="name"]')
    .evaluateAll((inputs) => inputs.map((input) => input.value));
  if (names.filter((n) => n === from).length !== 1) {
    throw new Error(`no one award called ${from} to rename: ${JSON.stringify(names)}`);
  }
  const form = renameForms(page).nth(names.indexOf(from));
  await form.locator('input[name="name"]').fill(name);
  await form.locator('button[type=submit]').click();
  // A save comes back to League settings, where the Awards row says "Saved" (its own mark).
  await page.locator('.settings-row [data-said="saved"]').first().waitFor({ timeout: 15_000 });
  await page.goto(settingsAwards);
  const value = await renameForms(page)
    .locator('input[name="name"]')
    .evaluateAll((inputs) => inputs.map((input) => input.value));
  if (value.includes(name)) weeklyName = name;
  return value.includes(name);
}

/** Gives `award` to `winner` (a team or player's name) on no week, in League settings →
 * Awards for the current season; true when the list of awards given then shows it. */
async function give(page, award, winner) {
  await page.goto(settingsAwards);
  const form = page.locator('form[data-form="award-give"]');
  await form.locator('select[name="awardType"]').selectOption({ label: `${award} (season)` });
  await form.locator('select[name="round"]').selectOption('');
  await form.locator('select[name="winner"]').selectOption({ label: winner });
  await Promise.all([page.waitForLoadState('load'), form.locator('button[type=submit]').click()]);
  await page.goto(settingsAwards);
  const given = page.locator('[data-awards="given"] li').filter({ hasText: award });
  const text = (await given.count()) > 0 ? await given.allInnerTexts() : [];
  return text.some((line) => line.includes(winner));
}

/** Adds an award given once a season, by its "Add an award" form; true when it is listed. */
async function addAward(page, name) {
  await page.goto(settingsAwards);
  const form = page.locator('form[data-form="award-type-add"]');
  await form.locator('input[name="name"]').fill(name);
  await form.locator('input[name="cadence"][value="season"]').check();
  await Promise.all([page.waitForLoadState('load'), form.locator('button[type=submit]').click()]);
  await page.goto(settingsAwards);
  const names = await renameForms(page)
    .locator('input[name="name"]')
    .evaluateAll((inputs) => inputs.map((input) => input.value));
  return names.includes(name);
}

/** Sets "Awards page" to on (true) or off (false) as the owner. */
async function setSwitch(page, on) {
  await page.goto(`${origin}/${slug}/admin/settings?section=features&setting=awards-page`);
  const section = page.locator(awardsSwitch);
  const asSelect = section.locator('select[name="value"]');
  if ((await asSelect.count()) > 0) await asSelect.selectOption(String(on));
  else await section.locator(`input[name="value"][value="${String(on)}"]`).check();
  return settingAnswer(page, awardsSwitch, section.locator('button[type=submit]').first());
}

if (browser) {
  await step('the owner signs in', async () => {
    const { context, page } = await owner();
    await page.goto(`${origin}/signin/made-up-people`);
    await Promise.all([
      page.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
      page.getByRole('button', { name: 'Open Practice Transfer as Practice Owner' }).click(),
    ]);
    if (new URL(page.url()).pathname === '/signup/password') {
      await page.getByLabel('Password').fill('a made-up chosen password');
      await Promise.all([
        page.waitForURL((url) => url.pathname !== '/signup/password'),
        page.getByRole('button', { name: 'Save and sign in' }).click(),
      ]);
      await answerNameScreen(page, 'Made-up', 'Owner');
    }
    ownerState = await context.storageState();
    await context.close();
  });
}

if (browser && ownerState !== undefined) {
  for (const scripts of [true, false]) {
    const label = scripts ? 'scripts on' : 'scripts off';
    await step(`the home and the awards page, ${label}`, async () => {
      const { context, page } = await owner(scripts);
      try {
        await page.goto(home);
        note(
          `${label}: the current season's home links "Awards"`,
          (await awardsLink(page).count()) === 1,
        );
        const href = await awardsLink(page).first().getAttribute('href');
        note(`${label}: the link is the awards page`, href === `/${slug}/awards`, String(href));
        await page.goto(`${home}?season=fall2025`);
        note(
          `${label}: the past season (no awards) is shown`,
          (await page.locator('[data-past-season]').count()) === 1,
        );
        note(
          `${label}: the past season's home, which has no awards, has no "Awards"`,
          (await awardsLink(page).count()) === 0,
        );
        await checkAwardsPage(page, label);
        await page.screenshot({
          path: picture(`awards-${scripts ? 'on' : 'off'}`),
          fullPage: true,
        });
      } finally {
        await context.close();
      }
    });
  }

  await step('League settings → Awards: the awards with Rename, and the kept name', async () => {
    const { context, page } = await owner();
    try {
      await page.goto(settingsAwards);
      note(
        'the settings list seven awards (two weekly, the five season ones), each with a Rename box',
        (await renameForms(page).count()) === 7,
      );
      const kept = await awardsPanel(page).locator('[data-awards="kept-notes"]').innerText();
      note('the kept name is listed for the owner', kept.includes('Nobody Known'), kept);
      const wide = await wideness(page);
      note('the settings page fits 390 wide', wide <= phone.width, String(wide));
      note('a rename with scripts on is saved', await rename(page, 'Made-up Week Star'));
      await checkAwardsPage(page, 'after a rename with scripts on', 'Made-up Week Star');
    } finally {
      await context.close();
    }
  });

  await step('a rename with scripts off', async () => {
    const { context, page } = await owner(false);
    try {
      note('a rename with scripts off is saved', await rename(page, 'Made-up Night Star'));
      await checkAwardsPage(page, 'after a rename with scripts off', 'Made-up Night Star');
    } finally {
      await context.close();
    }
  });

  // Finding 9 of 2.282-look: the rename box typed into with an attacker's text (the same
  // shape as harmful-text-test's, short enough for the box's 80 characters). It must be
  // saved and drawn as text, on League settings and on the awards page, scripts on.
  await step('a rename to harmful text is drawn as text', async () => {
    const harmful = `"'><img src=x onerror=__ran='aw' data-ran=aw><script>__ran='aw'</script>`;
    const { context, page } = await owner();
    const dialogs = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    try {
      note('harmful text: the rename is saved as typed', await rename(page, harmful));
      const ran = async (where) => {
        const found = await page.evaluate(() => ({
          ran: typeof window.__ran === 'undefined' ? null : String(window.__ran),
          made: document.querySelectorAll('[data-ran], [onerror], [onload]').length,
        }));
        note(
          `harmful text: nothing of it runs or is made on ${where}`,
          found.ran === null && found.made === 0,
          JSON.stringify(found),
        );
      };
      await ran('League settings → Awards');
      await checkAwardsPage(page, 'after a rename to harmful text', harmful);
      await ran('the awards page');
      const wide = await wideness(page);
      note('harmful text: the awards page fits 390 wide', wide <= phone.width, String(wide));
      note('harmful text: no dialog opened', dialogs.length === 0, dialogs.join('; '));
      note('harmful text: the award is renamed back', await rename(page, 'Made-up Night Star'));
    } finally {
      await context.close();
    }
  });

  await step('the owner gives a Playoffs MVP by hand, scripts on', async () => {
    const { context, page } = await owner();
    try {
      note(
        'scripts on: a Playoffs MVP given by hand is listed',
        await give(page, 'Playoffs MVP', 'Di Madeup'),
      );
      await page.goto(awardsPage);
      // As sent, not as drawn: award titles are drawn in capitals (step 2.316).
      const own = (await page.locator('[data-awards="season"]').textContent()) ?? '';
      note('scripts on: the awards page lists the Playoffs MVP', own.includes('Playoffs MVP'), own);
    } finally {
      await context.close();
    }
  });
  await step('the owner adds an award and gives it, scripts off', async () => {
    const { context, page } = await owner(false);
    try {
      note('scripts off: an award added is listed', await addAward(page, 'Made-up Sixth Player'));
      note(
        'scripts off: it is given by hand',
        await give(page, 'Made-up Sixth Player', 'Di Madeup'),
      );
      await page.goto(awardsPage);
      // As sent, not as drawn: award titles are drawn in capitals (step 2.316).
      const own = (await page.locator('[data-awards="season"]').textContent()) ?? '';
      note('scripts off: the awards page lists it', own.includes('Made-up Sixth Player'), own);
    } finally {
      await context.close();
    }
  });
  await step('an award added with harmful text is drawn as text', async () => {
    const harmful = `"'><img src=x onerror=__ran='ad' data-ran=ad><script>__ran='ad'</script>`;
    const { context, page } = await owner();
    const dialogs = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    try {
      note('harmful add: the award is added as typed', await addAward(page, harmful));
      const found = await page.evaluate(() => ({
        ran: typeof window.__ran === 'undefined' ? null : String(window.__ran),
        made: document.querySelectorAll('[data-ran], [onerror], [onload]').length,
      }));
      note(
        'harmful add: nothing of it runs or is made',
        found.ran === null && found.made === 0,
        JSON.stringify(found),
      );
      note('harmful add: no dialog opened', dialogs.length === 0, dialogs.join('; '));
    } finally {
      await context.close();
    }
  });
  await step('"Awards page" off hides the link and the page; on brings both back', async () => {
    const { context, page } = await owner();
    try {
      const off = await setSwitch(page, false);
      note('the owner switches the awards page off', off.saved, off.text);
      await page.goto(home);
      note('off: the home has no "Awards"', (await awardsLink(page).count()) === 0);
      const gone = await page.goto(awardsPage);
      note('off: the awards page is not found', gone?.status() === 404, String(gone?.status()));
      const on = await setSwitch(page, true);
      note('the owner switches it on again', on.saved, on.text);
      await page.goto(home);
      note('on again: the home links "Awards"', (await awardsLink(page).count()) === 1);
      const back = await page.goto(awardsPage);
      note('on again: the awards page answers 200', back?.status() === 200, String(back?.status()));
    } finally {
      await context.close();
    }
  });

  await step(
    'a youth league, a staff-only team: its player\'s award says "Name not shown"',
    async () => {
      const { context, page } = await owner();
      try {
        // The current season's Lakeside Owls (the admin's teams list is the current season's).
        await page.goto(`${origin}/${slug}/admin/teams`);
        const link = page.locator('[data-team-row] .staff-row-link', {
          hasText: /^Lakeside Owls$/,
        });
        await Promise.all([page.waitForURL(/\/admin\/teams\/[0-9a-f-]{36}/), link.first().click()]);
        await openTeamPart(page, 'numbers');
        const form = page.locator('form[data-form=team-roster-shown]');
        await form.locator('select[name=rosterVisibility]').selectOption('staff');
        await form.getByRole('button', { name: 'Save who sees the roster' }).click();
        const saved = page.getByText('Saved: who sees the roster of Lakeside Owls.');
        await saved.waitFor({ timeout: 15_000 });
        note("youth case: the Owls' roster is kept to their staff", await saved.isVisible());
        await page.goto(`${origin}/${slug}/admin/settings?section=league&setting=who-plays`);
        const plays = page.locator('form[data-form="who-plays"]');
        await plays.locator('input[type=radio][value="youth"]').check();
        await Promise.all([page.waitForLoadState('load'), plays.getByRole('button').click()]);
        await page
          .locator('li[data-row="who-plays"] [data-said="saved"]')
          .waitFor({ timeout: 15_000 });
        await page.goto(`${origin}/${slug}/admin/settings?section=league&setting=who-plays`);
        const chosen = await plays.locator('input[type=radio]:checked').inputValue();
        note('youth case: the league is now a youth league', chosen === 'youth', chosen);

        // His name in full, his first or last name alone, or his initials in any usual form.
        const named = (text) =>
          [/Cy Invented/, /\bCy\b/, /\bInvented\b/, /\bC\.\s?I\b/, /\bCI\b/].filter((r) =>
            r.test(text),
          );
        // The page as served, scripts' page data included (Next.js's inline rows).
        const served = async (address) => {
          const answer = await context.request.get(address);
          return { status: answer.status(), body: await answer.text() };
        };
        const pageData = (body) =>
          [...body.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)]
            .map((m) => JSON.parse(m[1]))
            .join('');

        const answer = await page.goto(awardsPage);
        note('youth case: the awards page answers 200', answer?.status() === 200);
        const weeks = await weeksOf(page);
        const first = weeks[1] ?? '';
        note('youth case: Week 1 says "Name not shown"', first.includes('Name not shown'), first);
        note(
          'youth case: the award is drawn as not shown',
          (await page.locator('[data-award-week="1"] [data-winner="not-shown"]').count()) === 1,
        );
        note(
          "youth case: the champion card says the Owls' roster is not shared",
          (await page
            .locator('[data-awards="season"] [data-champion-roster="not-shared"]')
            .count()) === 1,
        );
        const drawn = await page.locator('main').innerText();
        note(
          'youth case: the awards page never names him',
          named(drawn).length === 0,
          String(named(drawn)),
        );
        const awardsServed = await served(awardsPage);
        const awardsData = pageData(awardsServed.body);
        note('youth case: the awards page has page data', awardsData.includes('Name not shown'));
        note(
          "youth case: the awards page's markup and page data never name him",
          named(awardsServed.body).length === 0 && named(awardsData).length === 0,
          String([...named(awardsServed.body), ...named(awardsData)]),
        );

        await page.goto(home);
        const homeDrawn = await page.locator('main').innerText();
        note(
          "youth case: the season's home never names him",
          named(homeDrawn).length === 0,
          String(named(homeDrawn)),
        );
        const homeServed = await served(home);
        const homeData = pageData(homeServed.body);
        note("youth case: the season's home has page data", homeData !== '');
        note(
          "youth case: the season's home markup and page data never name him",
          named(homeServed.body).length === 0 && named(homeData).length === 0,
          String([...named(homeServed.body), ...named(homeData)]),
        );
        await page.goto(awardsPage);
        await page.screenshot({ path: picture('awards-youth-staff'), fullPage: true });
      } finally {
        await context.close();
      }
    },
  );
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Awards page browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Awards page browser check passed: ${checked.length} checks in a real browser.`);
