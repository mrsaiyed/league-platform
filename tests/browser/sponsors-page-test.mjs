// Step 2.283: a season's sponsors, in a real browser at 390 wide, on the made-up database with
// a made-up export brought in at start (LOCAL_SOURCE_EXPORT; every name invented, T-201). The
// export's current season has three sponsors (the title one, North's, a gold one) and its
// past season none. Its owner (the league is a draft only they see):
// - the current season's home lists the three by name, the sponsors page lists them with
//   their tiers (North's names its division), each link is http(s) and opens with
//   `rel="noopener"`; the past season's home lists its one; it fits 390 wide and passes
//   the accessibility checks, scripts on and off;
// - League settings → Your site → Sponsors: a rename with scripts on and one with scripts
//   off show on the sponsors page; "Move up" reorders; "Remove" (with its tick) takes one
//   off; "Add a sponsor" adds one last; a save from a page read before a change is refused
//   in plain words and keeps what was typed (scripts off);
// - the attack typed into a sponsor's name, tier and link (harmful-text-test's FIELDS name
//   them as typed here) is kept as text and never runs, on the settings page, the home and
//   the sponsors page;
// - "Sponsors page" (site.sponsors) switched off: the home has no sponsors and the page is
//   not found; switched on again, both are back.
// - Step 2.174 (S-331): the switch is in League settings → Features, which lists its four
//   switches and "4 of 4 on" (then "3 of 4 on"), fits 390 wide, and is reached from the old
//   Privacy address too; switched off, Your site says sponsors are off and links to the
//   switch. Switched off and on with scripts on, then again with scripts off. The league is a
//   draft only its owner sees, so the pages are checked as its owner: the switch is read the
//   same for every viewer.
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
const picture = (name) => `.local/2.283-${name}.png`;
const slug = 'practice-transfer';
const sponsorsSwitch = 'section[data-setting="site.sponsors"]';

// The made-up export, in the source's single-file shape (`{ tables: {...} }`).
const D = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [S1, S2] = [D(1), D(2)];
const [T1, T2, T3, T4] = [D(11), D(12), D(13), D(14)];
const [P1, P2, P3, P4] = [D(31), D(32), D(33), D(34)];
const team = (id, franchise, season, name, order) => ({
  id,
  franchise_id: franchise,
  captain: null,
  season_id: season,
  name,
  conference: 'North',
  sort_order: order,
});
const sponsor = (id, season, type, name, label, logo) => ({
  id,
  season_id: season,
  type,
  name,
  logo_url: logo,
  label,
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
      team(T3, D(21), S2, 'Lakeside Owls', 1),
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
    // The current season's three sponsors: the title one with an old logo, North's (on its
    // division), a gold one with a link.
    sponsors: [
      sponsor(
        D(71),
        S2,
        'title',
        'Made-up Bank',
        'Title Sponsor',
        'https://example.invalid/logo.png',
      ),
      sponsor(D(72), S2, 'conference_north', 'Made-up Bakery', null, null),
      sponsor(D(73), S2, 'gold', 'Made-up Garage', 'Gold', null),
      // A past season's one (fix 1): listed in League settings so it can be mended.
      sponsor(D(74), S1, 'gold', 'Made-up Old Diner', 'Gold', null),
    ],
  },
};
fs.mkdirSync('.local', { recursive: true });
const exportFile = path.resolve('.local/2.283-made-up-export.json');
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
const sponsorsPage = `${origin}/${slug}/sponsors`;
const settingsSite = `${origin}/${slug}/admin/settings?section=league&setting=site`;
const wideness = (page) => page.evaluate(() => document.documentElement.scrollWidth);
const panel = (page) => page.locator('section.settings-sponsors');
/** The current season's block, first in the panel (past seasons with sponsors follow). */
const currentBlock = (page) => panel(page).locator('[data-sponsors-season]').first();
/** A sponsor's own form (its name, tier and link) in League settings, by its saved name. */
const rowOf = (page, name) =>
  panel(page).locator(`li[data-sponsor-row]:has(input[name="name"][value="${name}"])`);
const changeForm = (page, name) => rowOf(page, name).locator('form:has(input[name="tier"])');

/**
 * The attack typed into a sponsor's boxes (harmful-text-test.mjs names `tier` and `link` in
 * its FIELDS as typed here, and `name` too: the stand-in it runs on draws no sponsors). Short
 * enough for the boxes (a tier holds 60); the link's is a web address the attack rides in.
 */
const harmfulField = (field) =>
  field === 'link'
    ? `https://example.invalid/"><img/src=x/data-ran=link/onerror=__ran=1>`
    : `"'><img src=x data-ran=${field} onerror=__ran=1>`;
const harmOn = (page) =>
  page.evaluate(() => ({
    ran: /** @type {{ __ran?: unknown }} */ (window).__ran ?? null,
    made: document.querySelectorAll('[data-ran]').length,
  }));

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

/** The sponsors as a page lists them, each "name tier". */
async function listed(page, place) {
  return page
    .locator(`[data-sponsors="${place}"] [data-sponsor]`)
    .evaluateAll((items) => items.map((item) => (item.textContent ?? '').trim()));
}

/** Checks the sponsors page as drawn now: the names in `names`' order, the links, the fit. */
async function checkSponsorsPage(page, label, names) {
  const answer = await page.goto(sponsorsPage);
  note(
    `${label}: the sponsors page answers 200`,
    answer?.status() === 200,
    String(answer?.status()),
  );
  const items = await listed(page, 'page');
  note(
    `${label}: the sponsors page lists ${names.join(', ')} in that order`,
    items.length === names.length && names.every((name, n) => (items[n] ?? '').startsWith(name)),
    JSON.stringify(items),
  );
  const links = await page
    .locator('[data-sponsors="page"] a')
    .evaluateAll((all) => all.map((a) => ({ href: a.getAttribute('href'), rel: a.rel })));
  note(
    `${label}: every sponsor link is http(s) and opens with rel="noopener"`,
    links.every((l) => /^https?:\/\//.test(l.href ?? '') && l.rel.split(' ').includes('noopener')),
    JSON.stringify(links),
  );
  const wide = await wideness(page);
  note(`${label}: the page fits 390 wide`, wide <= phone.width, String(wide));
  const problems = await accessibilityProblems(page);
  note(
    `${label}: the page passes the accessibility checks`,
    problems.length === 0,
    problems.join('; '),
  );
  return items;
}

/**
 * Sends one sponsor form and waits for the panel's own "Saved" (its mark), the first change
 * in a browser too; whether it came. What was saved is read back on the pages after.
 */
async function sendAndSaved(page, form) {
  await page.waitForLoadState('networkidle');
  await form.locator('button[type=submit]').first().click();
  try {
    await page
      .locator('section.settings-sponsors [data-said="saved"]')
      .waitFor({ timeout: 15_000 });
    return true;
  } catch {
    return false;
  }
}

/** Renames a sponsor in League settings → Your site. */
async function rename(page, from, to) {
  await page.goto(settingsSite);
  const form = changeForm(page, from);
  await form.locator('input[name="name"]').fill(to);
  return sendAndSaved(page, form);
}

const features = `${origin}/${slug}/admin/settings?section=features`;

/** Sets "Sponsors page" to on (true) or off (false) as the owner, in Features (step 2.174). */
async function setSwitch(page, on) {
  await page.goto(`${features}&setting=sponsors-page`);
  const section = page.locator(sponsorsSwitch);
  const asSelect = section.locator('select[name="value"]');
  if ((await asSelect.count()) > 0) await asSelect.selectOption(String(on));
  else await section.locator(`input[name="value"][value="${String(on)}"]`).check();
  return settingAnswer(page, sponsorsSwitch, section.locator('button[type=submit]').first());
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
    await step(`the home and the sponsors page, ${label}`, async () => {
      const { context, page } = await owner(scripts);
      try {
        await page.goto(home);
        const onHome = await listed(page, 'home');
        note(
          `${label}: the current season's home lists the three sponsors`,
          onHome.length === 3 && onHome.join(' ').includes('Made-up Bakery'),
          JSON.stringify(onHome),
        );
        await page.goto(`${home}?season=fall2025`);
        const past = await listed(page, 'home');
        note(
          `${label}: the past season's home lists its own one sponsor only`,
          past.length === 1 && (past[0] ?? '').startsWith('Made-up Old Diner'),
          JSON.stringify(past),
        );
        const items = await checkSponsorsPage(page, label, [
          'Made-up Bank',
          'Made-up Bakery',
          'Made-up Garage',
        ]);
        note(
          `${label}: North's sponsor names its division`,
          (items[1] ?? '').includes('North'),
          items[1] ?? '',
        );
        note(
          `${label}: the title sponsor's tier is the old label`,
          (items[0] ?? '').includes('Title Sponsor'),
          items[0] ?? '',
        );
        await page.screenshot({
          path: picture(`sponsors-${scripts ? 'on' : 'off'}`),
          fullPage: true,
        });
      } finally {
        await context.close();
      }
    });
  }

  await step('League settings → Your site: rename, move, remove and add, scripts on', async () => {
    const { context, page } = await owner();
    try {
      await page.goto(settingsSite);
      const blocks = panel(page).locator('[data-sponsors-season]');
      note(
        'the settings list the current season first, then the past season that has a sponsor',
        (await blocks.count()) === 2 &&
          (await blocks.nth(0).locator('h3').innerText()).startsWith('Fall 2026') &&
          (await blocks.nth(1).locator('h3').innerText()).startsWith('Fall 2025'),
        await blocks
          .locator('h3')
          .allInnerTexts()
          .then((all) => all.join(' | ')),
      );
      note(
        "the current season's three sponsors, each with its boxes",
        (await blocks.nth(0).locator('li[data-sponsor-row]').count()) === 3,
      );
      const division = changeForm(page, 'Made-up Bakery').locator('select[name="division"]');
      note(
        "North's sponsor's form has North chosen, with the whole season to choose",
        (await division.locator('option:checked').innerText()) === 'North' &&
          (await division.locator('option', { hasText: 'The whole season' }).count()) === 1,
      );
      const wide = await wideness(page);
      note('the settings page fits 390 wide', wide <= phone.width, String(wide));
      await page.screenshot({ path: picture('settings'), fullPage: true });
      note(
        'a rename with scripts on is saved',
        await rename(page, 'Made-up Bank', 'Made-up Savings Bank'),
      );
      await checkSponsorsPage(page, 'after a rename', [
        'Made-up Savings Bank',
        'Made-up Bakery',
        'Made-up Garage',
      ]);
      await page.goto(settingsSite);
      note(
        '"Move up" is saved',
        await sendAndSaved(
          page,
          rowOf(page, 'Made-up Garage').locator('form[data-form^="sponsor-move-up-"]'),
        ),
      );
      await checkSponsorsPage(page, 'after a move up', [
        'Made-up Savings Bank',
        'Made-up Garage',
        'Made-up Bakery',
      ]);
      await page.goto(settingsSite);
      const remove = rowOf(page, 'Made-up Bakery').locator('form[data-form^="sponsor-remove-"]');
      await remove.locator('input[name="confirm"]').check();
      note('"Remove" with its tick is saved', await sendAndSaved(page, remove));
      await checkSponsorsPage(page, 'after a removal', ['Made-up Savings Bank', 'Made-up Garage']);
      await page.goto(settingsSite);
      const add = currentBlock(page).locator('form[data-form^="sponsor-add-"]');
      await add.locator('input[name="name"]').fill('Made-up Florist');
      await add.locator('input[name="tier"]').fill('Friend');
      await add.locator('input[name="link"]').fill('https://example.invalid/florist');
      await add.locator('select[name="division"]').selectOption({ label: 'North' });
      note('"Add a sponsor" is saved', await sendAndSaved(page, add));
      await checkSponsorsPage(page, 'after an add', [
        'Made-up Savings Bank',
        'Made-up Garage',
        'Made-up Florist',
      ]);
      const florist = (await listed(page, 'page')).find((item) =>
        item.startsWith('Made-up Florist'),
      );
      note(
        'the added sponsor is of the division chosen',
        (florist ?? '').includes('North'),
        florist ?? '',
      );
      note(
        "a past season's sponsor is renamed in League settings",
        await rename(page, 'Made-up Old Diner', 'Made-up Fixed Diner'),
      );
      await page.goto(`${sponsorsPage}?season=fall2025`);
      const pastNow = await listed(page, 'page');
      note(
        "the past season's sponsors page shows the new name",
        pastNow.length === 1 && (pastNow[0] ?? '').startsWith('Made-up Fixed Diner'),
        JSON.stringify(pastNow),
      );
      await page.goto(sponsorsPage);
      const href = await page
        .locator('[data-sponsors="page"] a', { hasText: 'Made-up Florist' })
        .getAttribute('href');
      note(
        'the added sponsor links its address',
        href === 'https://example.invalid/florist',
        String(href),
      );
    } finally {
      await context.close();
    }
  });

  await step(
    'scripts off: a rename is saved, and a stale save is refused keeping what was typed',
    async () => {
      const { context, page } = await owner(false);
      const second = await owner(false);
      try {
        note(
          'a rename with scripts off is saved',
          await rename(page, 'Made-up Garage', 'Made-up Garage Two'),
        );
        await checkSponsorsPage(page, 'after a rename with scripts off', [
          'Made-up Savings Bank',
          'Made-up Garage Two',
          'Made-up Florist',
        ]);
        // Two pages read the same sponsor; the first saves, the second's save is refused.
        await page.goto(settingsSite);
        await second.page.goto(settingsSite);
        const first = changeForm(page, 'Made-up Florist');
        await first.locator('input[name="tier"]').fill('Best friend');
        note('the first page saves', await sendAndSaved(page, first));
        const stale = changeForm(second.page, 'Made-up Florist');
        await stale.locator('input[name="name"]').fill('Made-up Stale Name');
        await stale.locator('button[type=submit]').click();
        await second.page.waitForLoadState('load');
        const text = await second.page.locator('main').innerText();
        note(
          'the stale save is refused in plain words',
          text.includes('Someone else changed this while you were looking'),
          text.slice(0, 300),
        );
        const kept = await second.page
          .locator('section.settings-sponsors input[name="name"]')
          .evaluateAll((all) => all.map((i) => i.value));
        note(
          'the refused page keeps what was typed',
          kept.includes('Made-up Stale Name'),
          JSON.stringify(kept),
        );
        const items = await checkSponsorsPage(page, 'after the stale save', [
          'Made-up Savings Bank',
          'Made-up Garage Two',
          'Made-up Florist',
        ]);
        note(
          'the refused name was not saved',
          !items.join(' ').includes('Stale'),
          JSON.stringify(items),
        );
      } finally {
        await second.context.close();
        await context.close();
      }
    },
  );

  await step("the attack typed into a sponsor's name, tier and link stays text", async () => {
    const { context, page } = await owner();
    try {
      await page.goto(settingsSite);
      const add = currentBlock(page).locator('form[data-form^="sponsor-add-"]');
      await add.locator('input[name="name"]').fill(harmfulField('name'));
      await add.locator('input[name="tier"]').fill(harmfulField('tier'));
      await add.locator('input[name="link"]').fill(harmfulField('link'));
      note('the attack is saved as a sponsor', await sendAndSaved(page, add));
      for (const [where, at] of [
        ['the settings page', settingsSite],
        ['the home', home],
        ['the sponsors page', sponsorsPage],
      ]) {
        await page.goto(at);
        const harm = await harmOn(page);
        note(
          `${where}: the attack neither ran nor made an element`,
          harm.ran === null && harm.made === 0,
          JSON.stringify(harm),
        );
      }
      const text = await page.locator('[data-sponsors="page"]').innerText();
      note(
        'the sponsors page shows the attack as text',
        text.includes(harmfulField('name')) && text.includes(harmfulField('tier')),
        text,
      );
      const href = await page.locator('[data-sponsors="page"] a').last().getAttribute('href');
      note(
        'its link stays a web address',
        (href ?? '').startsWith('https://example.invalid/'),
        String(href),
      );
    } finally {
      await context.close();
    }
  });

  await step(
    'Features lists the four switches, fits 390 wide, and opens from the old address',
    async () => {
      const { context, page } = await owner();
      try {
        await page.goto(`${origin}/${slug}/admin/settings`);
        const value = page.locator('.settings-sections li[data-section="features"]');
        note(
          'the settings list shows Features with "4 of 4 on"',
          /Features[\s\S]*4 of 4 on/.test(await value.innerText()),
          await value.innerText(),
        );
        await page.goto(features);
        const rows = await page
          .locator('.settings-section-page[data-section="features"] [data-row]')
          .evaluateAll((all) => all.map((row) => row.getAttribute('data-row')));
        note(
          'Features holds player pages, live stats, awards and sponsors',
          JSON.stringify(rows) ===
            JSON.stringify(['player-pages', 'live-stats', 'awards-page', 'sponsors-page']),
          JSON.stringify(rows),
        );
        const wide = await wideness(page);
        note('Features fits 390 wide', wide <= phone.width, String(wide));
        await page.goto(`${origin}/${slug}/admin/settings?section=privacy&setting=sponsors-page`);
        note(
          "the old Privacy address opens the switch's page in Features",
          new URL(page.url()).search === '?section=features&setting=sponsors-page' &&
            (await page.locator(sponsorsSwitch).count()) === 1,
          page.url(),
        );
      } finally {
        await context.close();
      }
    },
  );

  for (const scripts of [true, false]) {
    const how = scripts ? 'scripts on' : 'scripts off';
    await step(
      `"Sponsors page" off hides the list and the page; on brings both back (${how})`,
      async () => {
        const { context, page } = await owner(scripts);
        try {
          const off = await setSwitch(page, false);
          note('the owner switches the sponsors page off', off.saved, off.text);
          await page.goto(home);
          note(
            'off: the home lists no sponsors',
            (await page.locator('[data-sponsors]').count()) === 0,
          );
          const gone = await page.goto(sponsorsPage);
          note(
            'off: the sponsors page is not found',
            gone?.status() === 404,
            String(gone?.status()),
          );
          await page.goto(`${origin}/${slug}/admin/settings`);
          const value = await page
            .locator('.settings-sections li[data-section="features"]')
            .innerText();
          note(`off (${how}): the list shows "3 of 4 on"`, value.includes('3 of 4 on'), value);
          await page.goto(settingsSite);
          const said = page.locator('[data-feature-off="sponsors"]');
          note(
            `off (${how}): Your site says sponsors are off, kept, with the way to the switch`,
            (await said.count()) === 1 &&
              (await said.innerText()).includes('Sponsors are switched off') &&
              (await said.locator('a').getAttribute('href')) ===
                `/${slug}/admin/settings?section=features&setting=sponsors-page`,
          );
          note(
            `off (${how}): the sponsors themselves are kept in Your site`,
            (await currentBlock(page).locator('li[data-sponsor-row]').count()) > 0,
          );
          const siteWide = await wideness(page);
          note(`off (${how}): Your site fits 390 wide`, siteWide <= phone.width, String(siteWide));
          const on = await setSwitch(page, true);
          note('the owner switches it on again', on.saved, on.text);
          await page.goto(home);
          note(
            'on again: the home lists sponsors',
            (await page.locator('[data-sponsors="home"]').count()) === 1,
          );
          const back = await page.goto(sponsorsPage);
          note(
            'on again: the sponsors page answers 200',
            back?.status() === 200,
            String(back?.status()),
          );
          await page.goto(settingsSite);
          note(
            `on again (${how}): Your site says nothing of the switch`,
            (await page.locator('[data-feature-off]').count()) === 0,
          );
        } finally {
          await context.close();
        }
      },
    );
  }
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Sponsors page browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Sponsors page browser check passed: ${checked.length} checks in a real browser.`);
