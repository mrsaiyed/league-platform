// Step 2.324: Edit site's History and preview sizes, in a real browser, on the made-up
// database with the same made-up export as edit-site-test brought in at start
// (LOCAL_SOURCE_EXPORT; every name invented, T-201). Its owner (the league is a draft only
// they see, so "a visitor" is the owner's public page, as in edit-site-test):
// - scripts off at 390 wide: a text block on Awards is published with one set of words, then
//   with another; History lists both versions, newest first, with who; "Restore to draft" on
//   the first puts its words back in the mirror and "Unpublished changes" shows, while the
//   public page still has the second words; Publish makes the first words public as a new
//   version, and the badge goes;
// - scripts off: the Phone, Tablet and Laptop links draw the mirror 390, 768 and 1280 wide,
//   the choice kept in the address and after a press; the page never scrolls sideways at 390;
// - step 2.330: in a window 1280 wide, Phone lays the home's parts out as the public home at
//   390 does, and nothing in the mirror passes its block's edge.
// That a restore changes no game, team or score is counted on the database
// (leagues-commands.test.ts), and who may restore is in the role rows (role-matrix.test.ts).
// Builds the app first unless given --no-build. Pictures go to `.local/` (never committed).
import fs from 'node:fs';
import path from 'node:path';
import {
  accessibilityProblems,
  answerNameScreen,
  buildNext,
  freePort,
  launch,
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
const picture = (name) => `.local/2.324-${name}.png`;
const slug = 'practice-transfer';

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
    // The current season's two weeks: a player, a team, a name nobody has; then a player.
    awards: [
      {
        id: D(61),
        season_id: S2,
        week: 1,
        mvp: 'Cy Invented',
        champ: 'Lakeside Owls',
        scoring: 'Nobody Known',
      },
      { id: D(62), season_id: S2, week: 2, akhlaq: 'Di Madeup' },
    ],
    content_blocks: [
      { id: D(81), key: 'hero_badge', value: 'Made-up Badge Two', season_id: S2 },
      { id: D(82), key: 'season_tag', value: 'A made-up season line', season_id: S2 },
    ],
  },
};
fs.mkdirSync('.local', { recursive: true });
const exportFile = path.resolve('.local/2.324-made-up-export.json');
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
const editor = (page = 'home', more = '') => `${origin}/${slug}/admin/site?page=${page}${more}`;
const wideness = (page) => page.evaluate(() => document.documentElement.scrollWidth);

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

/**
 * Presses a button and waits for its form's answer: the POST, then the page it is sent back
 * to. The address can be the same as before (a second "saved"), so what changed is waited
 * for by each check (`shows`), never assumed.
 */
async function press(page, button) {
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === 'POST'),
    button.click(),
  ]);
  await page.waitForLoadState('load');
  return page.locator('[data-said]').getAttribute('data-said');
}
/** Whether the page comes to hold `test` within ten seconds (false, never a pass, if not). */
async function shows(page, test, arg) {
  try {
    await page.waitForFunction(test, arg, { timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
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

/**
 * What each part that hides its overflow holds past its own edge, by its class: the most
 * for each class under `root` (step 2.330). A card's link words are pushed out of sight by
 * design, so the mirror is held to what the public page at 390 hides, never to nothing.
 */
function hiddenOf(page, root) {
  return page
    .locator(root)
    .first()
    .evaluate((top) => {
      const out = {};
      for (const el of top.querySelectorAll('*')) {
        const kind = el.getAttribute('class');
        if (kind === null || kind.startsWith('edit-') || el.getClientRects().length === 0) continue;
        if (!['hidden', 'clip'].includes(getComputedStyle(el).overflowX)) continue;
        out[kind] = Math.max(out[kind] ?? 0, el.scrollWidth - el.clientWidth);
      }
      return out;
    });
}

/**
 * How the home's parts are laid out under `root`: for the first drawn one of each kind, its
 * display, its number of grid columns and its flex direction (step 2.330).
 */
function layoutOf(page, root) {
  return page
    .locator(root)
    .first()
    .evaluate((top) => {
      const kinds = [
        '.home-pair',
        '.home-tables',
        '.home-next .ui-card-grid',
        '.ui-card-grid',
        '.ui-spot-row',
        '.ui-hero',
        '.ui-stat-strip',
        '.award-cards',
        '.public-bracket',
        '.home-leaders-beside',
      ];
      const out = {};
      for (const kind of kinds) {
        const el = [...top.querySelectorAll(kind)].find((one) => one.getClientRects().length > 0);
        if (el === undefined) continue;
        const style = getComputedStyle(el);
        const columns =
          style.gridTemplateColumns === 'none'
            ? 0
            : style.gridTemplateColumns
                .replace(/\[[^\]]*\]/g, '')
                .trim()
                .split(/\s+/).length;
        out[kind] = `${style.display} ${columns} ${style.flexDirection}`;
      }
      return out;
    });
}

const first = 'Made-up first version words';
const second = 'Made-up second version words';

/** Writes `text` into the Awards text block's body and publishes: the said codes. */
async function publishWords(page, text) {
  await page.goto(editor('awards', '&edit=text-1'));
  await page.locator('[name="option-body"]').fill(text);
  const saved = await press(page, page.getByRole('button', { name: 'Save' }));
  const published = await press(page, page.getByRole('button', { name: 'Publish' }));
  return `${saved},${published}`;
}
const versions = (page) =>
  page
    .locator('.edit-site-releases li[data-release]')
    .evaluateAll((all) => all.map((li) => Number(li.getAttribute('data-release'))));

if (browser && ownerState !== undefined) {
  await step('scripts off: publish twice, restore the first to the draft, publish it', async () => {
    const { context, page } = await owner(false);
    try {
      await page.goto(editor('awards', '&add=0'));
      note(
        'adding a text block is saved',
        (await press(page, page.locator('.edit-site-types button[value="text"]'))) === 'saved',
      );
      note(
        'the first words are published',
        (await publishWords(page, first)) === 'saved,published',
      );
      note(
        'the second words are published',
        (await publishWords(page, second)) === 'saved,published',
      );
      note(
        'after Publish no "Unpublished changes"',
        (await page.locator('[data-unpublished]').count()) === 0,
      );

      await page.getByRole('link', { name: 'History' }).click();
      await page.waitForLoadState('load');
      const listed = await versions(page);
      note(
        'History lists the versions newest first',
        listed.length >= 3 && listed.every((n, at) => at === 0 || listed[at - 1] > n),
        listed.join(),
      );
      const [newest, firstWords] = [listed[0], listed[1]];
      const newestLine = page.locator(`.edit-site-releases li[data-release="${newest}"]`);
      note(
        'the newest is marked as what visitors see, published by you',
        (await newestLine.innerText()).includes('Visitors see this one') &&
          (await newestLine.innerText()).includes('Published by you'),
        await newestLine.innerText(),
      );
      note('History fits 390 wide', (await wideness(page)) <= 390);
      const problems = await accessibilityProblems(page);
      note('scripts off: accessibility of History', problems.length === 0, problems.join('; '));
      await page.screenshot({ path: picture('history'), fullPage: true });

      const restore = page
        .locator(`.edit-site-releases li[data-release="${firstWords}"]`)
        .getByRole('button', { name: 'Restore to draft' });
      note('Restore to draft is said restored', (await press(page, restore)) === 'restored');
      note(
        'the page comes back with History open',
        (await page.locator('.edit-site-history').count()) === 1,
      );
      const mirror = await page.locator('.edit-site-page').innerText();
      note(
        'the mirror shows the first version',
        mirror.includes(first) && !mirror.includes(second),
        mirror.slice(0, 200),
      );
      note(
        '"Unpublished changes" shows',
        (await page.locator('[data-unpublished]').innerText()).includes('Unpublished changes'),
      );
      note(
        'History has no new version: the restore published nothing',
        (await versions(page)).join() === listed.join(),
      );
      await page.goto(awardsPage);
      const before = await page.locator('main').innerText();
      note(
        'a visitor still sees the second version before Publish',
        before.includes(second) && !before.includes(first),
      );

      await page.goto(editor('awards'));
      note(
        'Publish',
        (await press(page, page.getByRole('button', { name: 'Publish' }))) === 'published',
      );
      note('"Unpublished changes" goes', (await page.locator('[data-unpublished]').count()) === 0);
      await page.goto(awardsPage);
      const after = await page.locator('main').innerText();
      note(
        "a visitor sees the first version's page",
        after.includes(first) && !after.includes(second),
        after.slice(0, 200),
      );
      await page.goto(editor('awards', '&history=open'));
      const now = await versions(page);
      note('Publish made it a new version', now[0] === newest + 1, now.join());
    } finally {
      await context.close();
    }
  });

  await step(
    'scripts off: Phone, Tablet and Laptop draw the mirror 390, 768 and 1280 wide',
    async () => {
      const { context, page } = await owner(false);
      try {
        await page.setViewportSize({ width: 1400, height: 900 });
        for (const [name, width] of [
          ['Phone', 390],
          ['Tablet', 768],
          ['Laptop', 1280],
        ]) {
          await page.goto(editor('awards'));
          await page.locator('.edit-site-sizes').getByRole('link', { name }).click();
          await page.waitForLoadState('load');
          const drawn = await page.locator('.edit-site-page').evaluate((el) => el.offsetWidth);
          note(`${name}: the mirror is ${width} wide`, drawn === width, String(drawn));
          note(
            `${name}: the choice is in the address`,
            new URL(page.url()).searchParams.get('size') === name.toLowerCase(),
          );
        }
        // A press keeps the size (the hidden field and the address sent back to).
        await page.goto(editor('awards', '&size=tablet'));
        await press(
          page,
          page
            .locator('section[data-block] form.edit-block-bar button[value="down"]:not([disabled])')
            .first(),
        );
        note(
          'a press keeps the size',
          new URL(page.url()).searchParams.get('size') === 'tablet' &&
            (await page.locator('.edit-site-page').evaluate((el) => el.offsetWidth)) === 768,
        );
        await page.setViewportSize(phone);
        await page.goto(editor('awards', '&size=phone'));
        note(
          'Phone at 390: the mirror is drawn, the page does not scroll sideways',
          (await wideness(page)) <= 390,
          String(await wideness(page)),
        );
        await page.screenshot({ path: picture('phone-preview'), fullPage: true });
        await page.goto(editor('awards', '&size=laptop'));
        note('Laptop at 390: the page does not scroll sideways', (await wideness(page)) <= 390);
      } finally {
        await context.close();
      }
    },
  );

  // Step 2.330 (T-1029): in a window 1280 wide, Phone draws the mirror as a phone 390 wide
  // draws the page: the same layout of its parts as the public home at 390, and nothing of
  // a block past the block's edge (each block hides what passes it, so a cut is measured).
  await step('Phone in a 1280 window: the phone layout, nothing cut', async () => {
    const { context, page } = await owner(false);
    try {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(home);
      const wide = await layoutOf(page, 'main');
      await page.setViewportSize(phone);
      await page.goto(home);
      const narrow = await layoutOf(page, 'main');
      const hiddenOnPhone = await hiddenOf(page, 'main');
      note(
        'the public home is laid out otherwise at 1280 and at 390 (the check can tell)',
        JSON.stringify(wide) !== JSON.stringify(narrow) && Object.keys(narrow).length >= 3,
        JSON.stringify(narrow),
      );
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(editor('home', '&size=phone'));
      note(
        'the mirror is 390 wide',
        (await page.locator('.edit-site-page').evaluate((el) => el.offsetWidth)) === 390,
      );
      const mirrored = await layoutOf(page, '.edit-site-page');
      // The mirror frames each block alone, so the home's pairing of blocks is not in it.
      const shared = Object.keys(narrow).filter((key) => key in mirrored);
      const differ = shared.filter((key) => mirrored[key] !== narrow[key]);
      note(
        'Phone at 1280: the mirror has parts of the public home to compare',
        shared.length >= 3,
        `${shared.join()} of ${Object.keys(mirrored).join()}`,
      );
      note(
        'a part the mirror has is laid out otherwise at 1280 (so the comparison can tell)',
        shared.some((key) => wide[key] !== narrow[key]),
        shared.map((key) => `${key}: ${wide[key]} / ${narrow[key]}`).join('; '),
      );
      note(
        'Phone at 1280: each part is laid out as on the public home at 390',
        differ.length === 0,
        differ.map((key) => `${key}: ${mirrored[key]} not ${narrow[key]}`).join('; '),
      );
      // Each block is drawn in a part that hides or scrolls away what passes its edge
      // (`.edit-block-drawn`): what passes that edge is cut from the preview. A part of the
      // page that scrolls or hides by design (a wide table, a card's link words pushed out of
      // sight) is measured as a whole.
      const cut = await page.locator('.edit-site-page').evaluate((frame) => {
        const clips = (el) => getComputedStyle(el).overflowX !== 'visible';
        let most = { by: 0, what: '' };
        const pass = (by, el) => {
          if (by > most.by)
            most = {
              by: Math.round(by),
              what: `${el.getAttribute('class') || el.tagName} in ${el.parentElement?.getAttribute('class')} (${getComputedStyle(el).position} ${Math.round(el.getBoundingClientRect().width)}px ${getComputedStyle(el).clipPath} ${(el.textContent ?? '').slice(0, 30)})`,
            };
        };
        pass(frame.scrollWidth - frame.clientWidth, frame);
        const drawn = [...frame.querySelectorAll('.edit-block-drawn')];
        for (const part of drawn) {
          pass(part.scrollWidth - part.clientWidth, part);
          const edge = part.getBoundingClientRect();
          for (const el of part.querySelectorAll('*')) {
            const box = el.getBoundingClientRect();
            if (box.width === 0 || box.height === 0) continue;
            let up = el.parentElement;
            while (up !== part && up !== null && !clips(up)) up = up.parentElement;
            if (up !== part) continue;
            pass(Math.max(box.right - edge.right, edge.left - box.left), el);
          }
        }
        return { ...most, parts: drawn.length };
      });
      note('Phone at 1280: the mirror has blocks to measure', cut.parts >= 3, String(cut.parts));
      note(
        'Phone at 1280: nothing in the mirror passes its block (by more than 1px)',
        cut.by <= 1,
        `${cut.by}px: ${cut.what}`,
      );
      const hidden = await hiddenOf(page, '.edit-site-page');
      const more = Object.keys(hidden).filter(
        (kind) => hidden[kind] > (hiddenOnPhone[kind] ?? 0) + 20,
      );
      note(
        'Phone at 1280: no part hides 20px more than on the public home at 390',
        more.length === 0,
        more
          .map((kind) => `${kind}: ${hidden[kind]}px, ${hiddenOnPhone[kind] ?? 0}px at 390`)
          .join('; '),
      );
      await page.screenshot({ path: picture('phone-in-wide-window'), fullPage: true });
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Edit site history browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Edit site history browser check passed: ${checked.length} checks in a real browser.`);
