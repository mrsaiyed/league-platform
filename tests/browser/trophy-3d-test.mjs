// Step 2.310: the 3D trophy, in a real browser, on the made-up database with a made-up export
// brought in at start (LOCAL_SOURCE_EXPORT; every name invented, T-201). Both of the export's
// seasons have a champion (Fall 2025: Hilltop Foxes, Fall 2026: Lakeside Owls). Its owner:
// - scripts off: in Edit site adds a trophy to Awards, chooses "The 3D trophy" and its title,
//   saves and publishes; the awards page then draws the trophy's plates as plain cards, both
//   champions oldest first, and the plates as a list for a screen reader; it fits 390 wide;
// - scripts on, the league's home and standings (no 3D trophy on them) load no three.js: no
//   script the browser is sent holds it (T-102);
// - scripts on, the awards page at 390 wide with reduced motion: the three.js chunk is
//   fetched and either the 3D canvas is drawn (the stage marked ready, upright, the turning
//   controls shown) or, where this browser has no WebGL2, the plain cards stay with both
//   champions; a picture at 390 and one at 1280 go to `.local/` (never committed); it passes
//   the accessibility checks;
// - scripts on without reduced motion: the trophy is raised by scrolling (the section is
//   taller than the screen), where WebGL2 is there.
// Builds the app first unless given --no-build.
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
const laptop = { width: 1280, height: 900 };
const picture = (name) => `.local/2.349-${name}.png`;
const slug = 'practice-transfer';
// three.js's own words, in the chunk that carries it and in no other script.
const THREE_MARK = 'WebGLRenderer';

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
      team(T2, D(22), S1, 'Hilltop Foxes', 2, 'Bo Sample'),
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
    ],
    stat_definitions: [
      { id: D(51), name: 'Points', slug: 'points', unit: null, sort_order: 1, scope: 'player' },
    ],
    game_stat_values: [
      { game_id: D(42), player_id: P3, stat_definition_id: D(51), value: 30, team_id: T3 },
    ],
    awards: [
      { id: D(61), season_id: S1, week: 1, champ: 'Hilltop Foxes' },
      { id: D(62), season_id: S2, week: 1, champ: 'Lakeside Owls' },
    ],
    content_blocks: [],
  },
};
fs.mkdirSync('.local', { recursive: true });
const exportFile = path.resolve('.local/2.310-made-up-export.json');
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

const awardsPage = `${origin}/${slug}/awards`;
const editor = (page, more = '') => `${origin}/${slug}/admin/site?page=${page}${more}`;
const wideness = (page) => page.evaluate(() => document.documentElement.scrollWidth);
const trophyTitle = 'Made-up League Champions';

let ownerState;
async function owner(options = {}) {
  const context = await browser.newContext({
    viewport: phone,
    ...options,
    ...(ownerState === undefined ? {} : { storageState: ownerState }),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return { context, page };
}
async function press(page, button) {
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === 'POST'),
    button.click(),
  ]);
  await page.waitForLoadState('load');
  return page.locator('[data-said]').getAttribute('data-said');
}
/** Every script the page is sent, kept by its address with its text, as it arrives. */
function scriptsOf(page) {
  const scripts = new Map();
  page.on('response', async (response) => {
    if (response.request().resourceType() !== 'script') return;
    try {
      scripts.set(response.url(), await response.text());
    } catch {
      scripts.set(response.url(), '');
    }
  });
  return scripts;
}
const carriesThree = (scripts) => [...scripts.values()].some((text) => text.includes(THREE_MARK));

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
  await step(
    'scripts off: the 3D trophy chosen in Edit site, published and drawn plain',
    async () => {
      const { context, page } = await owner({ javaScriptEnabled: false });
      try {
        await page.goto(editor('awards', '&add=0'));
        note(
          'a trophy added',
          (await press(page, page.locator('.edit-site-types button[value="trophy"]'))) === 'saved',
        );
        const id = await page
          .locator('section[data-block^="trophy"]')
          .first()
          .getAttribute('data-block');
        await page.goto(editor('awards', `&edit=${id}`));
        const styles = await page
          .locator('select[name="option-style"] option')
          .evaluateAll((all) => all.map((o) => `${o.value}=${o.textContent}`));
        note(
          'the style list offers the 3D trophy',
          styles.includes('3d=The 3D trophy'),
          styles.join(),
        );
        const metals = await page
          .locator('select[name="option-metal"] option')
          .evaluateAll((all) => all.map((o) => o.value));
        note(
          'the metal list offers four metals',
          ['brass', 'gold', 'silver', 'bronze'].every((m) => metals.includes(m)),
          metals.join(),
        );
        await page.locator('select[name="option-style"]').selectOption('3d');
        await page.locator('[name="option-title"]').fill(trophyTitle);
        note(
          'the options are saved',
          (await press(page, page.getByRole('button', { name: 'Save' }))) === 'saved',
        );
        await page.goto(editor('awards'));
        note(
          'the mirror draws the 3D trophy',
          (await page.locator('[data-trophy="3d"]').count()) === 1,
        );
        note(
          'Publish',
          (await press(page, page.getByRole('button', { name: 'Publish' }))) === 'published',
        );
        await page.goto(awardsPage);
        const trophy = page.locator('[data-trophy="3d"]');
        note('published: the awards page draws the 3D trophy', (await trophy.count()) === 1);
        const plates = await page
          .locator('[data-trophy-plates] .trophy-card')
          .evaluateAll((all) => all.map((c) => c.innerText.replace(/\s+/g, ' ').trim()));
        note(
          'scripts off: both champions as plain plates, oldest first',
          plates.length === 2 &&
            plates[0].startsWith('Hilltop Foxes Fall 2025') &&
            plates[1].startsWith('Lakeside Owls Fall 2026'),
          plates.join(' | '),
        );
        note(
          'scripts off: the plates are seen',
          await page.locator('[data-trophy-plates]').isVisible(),
        );
        const list = await page.locator('[data-trophy-list] li').allTextContents();
        note(
          'scripts off: the list for a screen reader names both champions and the captain',
          list.length === 2 &&
            list[0].includes('Hilltop Foxes') &&
            list[1].includes('Captain: Cy Invented'),
          list.join(' | '),
        );
        note(
          'scripts off: the title',
          ((await page.locator('main').textContent()) ?? '').includes(trophyTitle),
        );
        note(
          'scripts off: no turning controls are shown',
          !(await page.locator('.trophy-controls').isVisible()),
        );
        note('scripts off: fits 390 wide', (await wideness(page)) <= 390);
      } finally {
        await context.close();
      }
    },
  );

  await step('scripts on: pages without the 3D trophy load no three.js', async () => {
    const { context, page } = await owner();
    try {
      for (const address of [`${origin}/${slug}`, `${origin}/${slug}/standings`]) {
        const scripts = scriptsOf(page);
        await page.goto(address);
        await page.waitForLoadState('networkidle');
        await page.mouse.wheel(0, 20_000);
        await page.waitForTimeout(1_000);
        note(`${new URL(address).pathname}: scripts were sent`, scripts.size > 0);
        note(
          `${new URL(address).pathname}: no three.js among them`,
          !carriesThree(scripts),
          [...scripts.keys()].join(),
        );
      }
    } finally {
      await context.close();
    }
  });

  for (const [label, viewport] of [
    ['390', phone],
    ['1280', laptop],
  ]) {
    await step(`scripts on, reduced motion, ${label} wide: the trophy drawn`, async () => {
      const { context, page } = await owner({ viewport, reducedMotion: 'reduce' });
      try {
        const scripts = scriptsOf(page);
        await page.goto(awardsPage);
        const root = page.locator('[data-trophy="3d"]');
        const hasWebgl2 = await page.evaluate(() => {
          try {
            return document.createElement('canvas').getContext('webgl2') !== null;
          } catch {
            return false;
          }
        });
        checked.push(`this browser ${hasWebgl2 ? 'has' : 'has no'} WebGL2`);
        await root.scrollIntoViewIfNeeded();
        await page.waitForFunction(() => document.querySelector('[data-trophy-mount]') !== null);
        // The drawing is fetched when the trophy comes near, on every browser.
        for (let waited = 0; waited < 15_000 && !carriesThree(scripts); waited += 250) {
          await page.waitForTimeout(250);
        }
        note(
          `${label}: the three.js chunk is fetched when the trophy is near`,
          carriesThree(scripts),
        );
        if (hasWebgl2) {
          let ready = true;
          try {
            await page.waitForSelector('.trophy-scroll.is-ready', { timeout: 30_000 });
          } catch {
            ready = false;
          }
          note(
            `${label}: the 3D canvas is drawn`,
            ready && (await page.locator('.trophy-canvas').isVisible()),
          );
          note(
            `${label}: reduced motion starts upright`,
            (await page.locator('.trophy-stage.is-upright').count()) === 1,
          );
          note(
            `${label}: reduced motion does not pin the page`,
            (await page.locator('.trophy-scroll.is-static').count()) === 1,
          );
          note(
            `${label}: the plain plates make way`,
            !(await page.locator('[data-trophy-plates]').isVisible()),
          );
          note(
            `${label}: the turning controls are shown`,
            await page.locator('.trophy-arrow').first().isVisible(),
          );
          const before = await page.locator('.trophy-face-label').innerText();
          await page.locator('.trophy-arrow[data-turn="1"]').click();
          let turned = true;
          try {
            await page.waitForFunction(
              (was) => document.querySelector('.trophy-face-label')?.textContent !== was,
              before,
              { timeout: 5_000 },
            );
          } catch {
            turned = false;
          }
          note(`${label}: an arrow turns the trophy to another face`, turned, before);
          await page.locator('.trophy-arrow[data-turn="-1"]').click();
          await page.waitForTimeout(1_500);
        } else {
          await page.waitForTimeout(1_000);
          const plates = await page.locator('[data-trophy-plates] .trophy-card').allInnerTexts();
          note(
            `${label}: no WebGL2: the plain plates stay with both champions`,
            (await page.locator('[data-trophy-plates]').isVisible()) &&
              plates.join(' ').includes('Hilltop Foxes') &&
              plates.join(' ').includes('Lakeside Owls'),
          );
          note(
            `${label}: no WebGL2: the stage is never marked ready`,
            (await page.locator('.trophy-scroll.is-ready').count()) === 0,
          );
        }
        const list = await page.locator('[data-trophy-list] li').allTextContents();
        note(
          `${label}: the screen-reader list names both champions`,
          list.length === 2,
          list.join(' | '),
        );
        // Step 2.349: the heading centred in small spaced capitals, the turn arrows thin
        // chevrons drawn as icons that keep their accessible names.
        const heading = page.locator('.trophy-3d-section .ui-section-head h2').first();
        const headingLook = await heading.evaluate((h) => {
          const style = getComputedStyle(h);
          const row = getComputedStyle(h.parentElement);
          return {
            caps: style.textTransform,
            spaced: parseFloat(style.letterSpacing) > 2,
            centred: row.justifyContent === 'center' && row.textAlign === 'center',
          };
        });
        note(
          `${label}: the heading is centred small spaced capitals`,
          headingLook.caps === 'uppercase' && headingLook.spaced && headingLook.centred,
          JSON.stringify(headingLook),
        );
        const arrows = page.locator('.trophy-arrow');
        note(
          `${label}: both turn arrows are chevron icons with their names`,
          (await arrows.locator('svg path').count()) === 2 &&
            (await arrows.nth(0).getAttribute('aria-label')) === 'Turn the trophy left' &&
            (await arrows.nth(1).getAttribute('aria-label')) === 'Turn the trophy right' &&
            !(await arrows.allTextContents()).join('').trim(),
        );
        note(`${label}: fits its width`, (await wideness(page)) <= viewport.width);
        await root.screenshot({ path: picture(`trophy-${label}`) });
        const problems = await accessibilityProblems(page);
        note(
          `${label}: accessibility of the awards page`,
          problems.length === 0,
          problems.join('; '),
        );
      } finally {
        await context.close();
      }
    });
  }

  await step('scripts on: scrolling raises the trophy', async () => {
    const { context, page } = await owner();
    try {
      await page.goto(awardsPage);
      const hasWebgl2 = await page.evaluate(
        () => document.createElement('canvas').getContext('webgl2') !== null,
      );
      if (!hasWebgl2) {
        checked.push('no WebGL2 here: scrolling the trophy up is not tried');
        return;
      }
      await page.locator('[data-trophy="3d"]').scrollIntoViewIfNeeded();
      await page.waitForSelector('.trophy-scroll.is-ready', { timeout: 30_000 });
      const tall = await page.evaluate(() => {
        const root = document.querySelector('.trophy-scroll');
        return (
          root !== null &&
          root.classList.contains('is-scroll') &&
          root.getBoundingClientRect().height > window.innerHeight * 2
        );
      });
      note('the section is taller than the screen while the trophy rises', tall);
      const top = await page.evaluate(
        () => document.querySelector('.trophy-scroll').getBoundingClientRect().top + window.scrollY,
      );
      await page.evaluate((y) => window.scrollTo(0, y + window.innerHeight * 1.3), top);
      let upright = true;
      try {
        await page.waitForSelector('.trophy-stage.is-upright', { timeout: 10_000 });
      } catch {
        upright = false;
      }
      note('scrolled through, the trophy stands upright', upright);
      const under = await page.evaluate(() => {
        const stage = document.querySelector('.trophy-stage').getBoundingClientRect();
        const header = document.querySelector('.site-header')?.getBoundingClientRect();
        return { stage: stage.top, header: header === undefined ? 0 : header.bottom };
      });
      note(
        'the pinned stage starts under the site header, not behind it',
        Math.abs(under.stage - under.header) <= 1 && under.header > 0,
        JSON.stringify(under),
      );
      note(
        'while scrolled through, the stage is pinned',
        (await page.locator('.trophy-scroll.is-pinned').count()) === 1,
      );
    } finally {
      await context.close();
    }
  });
}

if (browser && ownerState !== undefined) {
  await step(
    "scripts on: in Edit site's mirror the trophy stands upright, never pinned",
    async () => {
      const { context, page } = await owner();
      try {
        await page.goto(editor('awards'));
        const root = page.locator('.edit-site-page [data-trophy="3d"]');
        await root.scrollIntoViewIfNeeded();
        const hasWebgl2 = await page.evaluate(
          () => document.createElement('canvas').getContext('webgl2') !== null,
        );
        if (!hasWebgl2) {
          checked.push('no WebGL2 here: the mirror keeps its plain plates');
          return;
        }
        await page.waitForSelector('.edit-site-page .trophy-scroll.is-ready', { timeout: 30_000 });
        note(
          'the mirror: the trophy is static',
          (await page.locator('.edit-site-page .trophy-scroll.is-static').count()) === 1 &&
            (await page.locator('.edit-site-page .trophy-scroll.is-scroll').count()) === 0,
        );
        note('the mirror: fits 390 wide', (await wideness(page)) <= 390);
      } finally {
        await context.close();
      }
    },
  );
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`3D trophy browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `3D trophy browser check passed: ${checked.length} checks in a real browser (${checked.filter((c) => c.includes('WebGL2')).join('; ')}).`,
);
