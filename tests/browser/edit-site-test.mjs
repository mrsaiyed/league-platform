// Step 2.308: Admin → Edit site, the first cut, in a real browser at 390 wide, on the made-up
// database with a made-up export brought in at start (LOCAL_SOURCE_EXPORT; every name
// invented, T-201). Its owner (the league is a draft only they see; a visitor is a second,
// signed-out browser, which is refused the draft league, so "a visitor" here is the owner's
// public page read before and after Publish):
// - Edit site draws Home from the draft, every block with Edit, Move up, Move down, Hide and
//   Remove, a page picker and "Add a block here"; it fits 390 wide and passes the
//   accessibility checks, scripts on and off;
// - scripts off: on Awards a text block is added, its options typed (an attacker's text in
//   every text box of the side panel) and saved; the public awards page does not show it
//   until Publish, then shows it, drawn as text, nothing of it run;
// - scripts off: on Awards a trophy and a champion card are offered, added, drawn in the
//   mirror from the season's champion and published (step 2.307 part c).
// - scripts on: on Home a text block is added, moved up, and the banner hidden; after
//   Publish the public home has the text and no banner, and Edit site still shows the hidden
//   banner, marked.
// - step 2.309: the transfer left the old site's order in the draft (Home: banner with the
//   export's hero_badge and season_tag, numbers, results (no champion card since 2.316 fix 1), standings, the
//   bracket, the week's and the season's awards, the trophy, then the platform's other blocks
//   hidden; Awards: the champion card, the week's, the season's). Since T-956 (2.313 fix 1)
//   it also published them, the site never having had pages published by a person: the
//   public home shows the old site's banner before any Publish, and the menu has Awards.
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
const picture = (name) => `.local/2.308-${name}.png`;
const slug = 'practice-transfer';
const awardsSwitch = 'section[data-setting="site.awards"]';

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
const editor = (page = 'home', more = '') => `${origin}/${slug}/admin/site?page=${page}${more}`;
const wideness = (page) => page.evaluate(() => document.documentElement.scrollWidth);
const attack = '<img src=x onerror="window.__edited=1"><script>window.__edited=1</script>';
const words = 'Made-up welcome words';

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
const bar = (page, id) => page.locator(`section[data-block="${id}"] form.edit-block-bar`);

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
    await step(`Edit site draws the home from the draft, ${label}`, async () => {
      const { context, page } = await owner(scripts);
      try {
        await page.goto(editor());
        note(
          `${label}: the heading`,
          (await page.locator('.edit-site-head h1').innerText()) === 'Edit site',
        );
        const ids = await page
          .locator('section[data-block]')
          .evaluateAll((all) => all.map((s) => s.getAttribute('data-block')));
        note(
          `${label}: the old site's order, the platform's other blocks after it`,
          ids.join() ===
            'banner,numbers,results,standings,bracket,week-awards,season-awards,trophy,upcoming,leaders,sponsors,call',
          ids.join(),
        );
        const hidden = await page
          .locator('section[data-block][data-hidden="true"]')
          .evaluateAll((all) => all.map((s) => s.getAttribute('data-block')));
        note(
          `${label}: the platform's other blocks start hidden`,
          hidden.join() === 'upcoming,leaders,call',
          hidden.join(),
        );
        // The text as sent (the badge is drawn in capitals by its style, not its words).
        const banner = await page
          .locator('section[data-block="banner"] .edit-block-drawn')
          .evaluate((el) => el.textContent ?? '');
        note(
          `${label}: the banner has the old site's badge and season line`,
          banner.includes('Made-up Badge Two') && banner.includes('A made-up season line'),
          banner.slice(0, 200),
        );
        for (const name of ['Edit', 'Move up', 'Move down', 'Hide', 'Remove']) {
          note(
            `${label}: the banner's bar has ${name}`,
            (await bar(page, 'banner').getByText(name, { exact: true }).count()) === 1,
          );
        }
        note(
          `${label}: the banner is drawn from real data`,
          (
            await page.locator('section[data-block="banner"] .edit-block-drawn').innerText()
          ).trim() !== '',
        );
        note(
          `${label}: the page picker`,
          (await page
            .locator(
              'nav.edit-site-pages a:not(.edit-site-design-link):not(.edit-site-history-link)',
            )
            .count()) === 4,
        );
        note(
          `${label}: fits 390 wide`,
          (await wideness(page)) <= 390,
          String(await wideness(page)),
        );
        const problems = await accessibilityProblems(page);
        note(`${label}: accessibility`, problems.length === 0, problems.join('; '));
        await page.screenshot({ path: picture(`home-${scripts ? 'on' : 'off'}`), fullPage: true });
      } finally {
        await context.close();
      }
    });
  }

  await step(
    'scripts off: a text block on Awards, typed, saved, unseen until Publish',
    async () => {
      const { context, page } = await owner(false);
      try {
        await page.goto(editor('awards'));
        const awardIds = await page
          .locator('section[data-block]')
          .evaluateAll((all) => all.map((s) => s.getAttribute('data-block')));
        note(
          "Awards in the old site's order",
          awardIds.join() === 'week-awards,season-awards',
          awardIds.join(),
        );
        await page.goto(editor('awards', '&add=1'));
        note(
          'the block list offers Text',
          (await page.locator('.edit-site-types button[value="text"]').count()) === 1,
        );
        note(
          'the block list offers no banner on Awards',
          (await page.locator('.edit-site-types button[value="banner"]').count()) === 0,
        );
        note(
          'adding is saved',
          (await press(page, page.locator('.edit-site-types button[value="text"]'))) === 'saved',
        );
        await page.goto(editor('awards', '&edit=text-1'));
        await page.locator('[name="option-title"]').fill(attack.slice(0, 80));
        await page.locator('[name="option-body"]').fill(`${words} ${attack}`);
        note(
          'the options are saved',
          (await press(page, page.getByRole('button', { name: 'Save' }))) === 'saved',
        );
        note('the side panel fits 390 wide', (await wideness(page)) <= 390);
        // The Awards mirror is the real page drawn inside the editor's: its head is there, as
        // a level-two heading, and the whole still has one main area and one level-one heading.
        note(
          'the Awards mirror draws the page head under the editor',
          (await page.locator('.edit-site-page .ui-page-head h2').count()) === 1,
        );
        const awardsProblems = await accessibilityProblems(page);
        note(
          'scripts off: accessibility of the Awards mirror',
          awardsProblems.length === 0,
          awardsProblems.join('; '),
        );
        await page.goto(awardsPage);
        note(
          'the draft is not on the public awards page',
          !(await page.locator('body').innerText()).includes(words),
        );
        await page.goto(editor('awards'));
        note(
          'Publish',
          (await press(page, page.getByRole('button', { name: 'Publish' }))) === 'published',
        );
        await page.goto(awardsPage);
        const text = await page.locator('main').innerText();
        note(
          'published: the awards page shows the words',
          text.includes(words),
          text.slice(0, 200),
        );
        note('the attack is drawn as text', text.includes('<script>'));
      } finally {
        await context.close();
      }
    },
  );

  // Step 2.307 part c: the trophy and the champion card are offered and drawn in the mirror
  // from the season's champion (the transfer's Championship: Lakeside Owls), then published.
  await step(
    'scripts off: a trophy and a champion card on Awards, drawn, then published',
    async () => {
      const { context, page } = await owner(false);
      try {
        await page.goto(editor('awards', '&add=0'));
        for (const type of ['champion-card', 'trophy']) {
          note(
            `the block list offers ${type} on Awards`,
            (await page.locator(`.edit-site-types button[value="${type}"]`).count()) === 1,
          );
        }
        note(
          'the block list offers no bracket on Awards',
          (await page.locator('.edit-site-types button[value="bracket"]').count()) === 0,
        );
        note(
          'a trophy added',
          (await press(page, page.locator('.edit-site-types button[value="trophy"]'))) === 'saved',
        );
        // The starting Awards has no champion card block (2.315): add one, as the trophy.
        await page.goto(editor('awards', '&add=0'));
        note(
          'a champion card added',
          (await press(page, page.locator('.edit-site-types button[value="champion-card"]'))) ===
            'saved',
        );
        await page.goto(editor('awards'));
        // An added trophy with no style chosen hangs as banners (S-323, step 2.318).
        const trophy = page.locator('[data-trophy="banner-wall"]');
        note('the mirror draws the trophy', (await trophy.count()) === 1);
        note(
          'the trophy names the champion',
          (await trophy.count()) === 1 && (await trophy.innerText()).includes('Lakeside Owls'),
        );
        const plate = page.locator('[data-champion-plate]');
        note(
          'the mirror draws the champion card',
          (await plate.count()) === 1 && (await plate.innerText()).includes('Lakeside Owls'),
        );
        note('the editor fits 390 wide', (await wideness(page)) <= 390);
        await page.goto(editor('home', '&add=0'));
        note(
          'the block list offers the bracket, the trophy and the champion card on Home',
          (await page
            .locator('.edit-site-types button')
            .evaluateAll((all) => all.map((b) => b.getAttribute('value')).join())) !== '' &&
            (await page.locator('.edit-site-types button[value="bracket"]').count()) === 1 &&
            (await page.locator('.edit-site-types button[value="trophy"]').count()) === 1 &&
            (await page.locator('.edit-site-types button[value="champion-card"]').count()) === 1,
        );
        await page.goto(editor('awards'));
        note(
          'Publish',
          (await press(page, page.getByRole('button', { name: 'Publish' }))) === 'published',
        );
        await page.goto(awardsPage);
        note('published: the awards page draws the trophy', (await trophy.count()) === 1);
        note('published: the awards page draws the champion card', (await plate.count()) === 1);
        await page.screenshot({ path: picture('awards-trophy'), fullPage: true });
      } finally {
        await context.close();
      }
    },
  );

  await step(
    'scripts on: a text block moved up and the banner hidden on Home, then published',
    async () => {
      const { context, page } = await owner(true);
      try {
        await page.goto(editor('home', '&add=12'));
        note(
          'a text block at the end',
          (await press(page, page.locator('.edit-site-types button[value="text"]'))) === 'saved',
        );
        note(
          'moved up once',
          (await press(page, bar(page, 'text-1').getByRole('button', { name: 'Move up' }))) ===
            'saved',
        );
        // Read the order only once the saved page has settled (the save reloads the page).
        const movedUp = await shows(page, () =>
          [...document.querySelectorAll('section[data-block]')]
            .map((s) => s.dataset.block)
            .join()
            .endsWith('text-1,call'),
        );
        const ids = await page
          .locator('section[data-block]')
          .evaluateAll((all) => all.map((s) => s.getAttribute('data-block')));
        note('the text stands before the call to join', movedUp, ids.join());
        note(
          'the banner hidden',
          (await press(page, bar(page, 'banner').getByRole('button', { name: 'Hide' }))) ===
            'saved',
        );
        note(
          'marked hidden',
          await shows(page, () =>
            document.querySelector('section[data-block="banner"][data-hidden="true"]'),
          ),
        );
        await page.goto(home);
        note(
          'the public home still has its banner before Publish',
          (await page.locator('.ui-hero').count()) > 0,
        );
        // T-956: the transfer published its starting pages, so the public home already shows
        // the old site's badge and second line (the text as sent: capitals are its style).
        const hero = await page
          .locator('.ui-hero')
          .first()
          .evaluate((el) => el.textContent ?? '');
        note(
          "published by the transfer: the public banner has the old site's badge and line",
          hero.includes('Made-up Badge Two') && hero.includes('A made-up season line'),
          hero.slice(0, 200),
        );
        note('the menu has Awards', (await page.locator('nav a[href$="/awards"]').count()) > 0);
        await page.goto(editor('home'));
        note(
          'Publish',
          (await press(page, page.getByRole('button', { name: 'Publish' }))) === 'published',
        );
        await page.goto(home);
        note('published: no banner on the home', (await page.locator('.ui-hero').count()) === 0);
        note(
          'published: the text on the home',
          (await page.locator('main').innerText()).includes('Write your text here.'),
        );
        note('nothing typed was run', (await page.evaluate(() => window.__edited)) === undefined);
        await page.screenshot({ path: picture('home-published'), fullPage: true });
      } finally {
        await context.close();
      }
    },
  );

  // Step 2.339: presses made before the previous one has saved are kept, in order, each
  // carrying the version the owner's own save before it made; a second window's stale press is
  // still refused. On a slowed network (each request 400 ms more), scripts on, 390 wide.
  await step(
    'scripts on: five quick presses on a slowed network are all kept, in order',
    async () => {
      const { context, page } = await owner(true);
      try {
        await context.addInitScript(() => {
          window.__saids = [];
          new MutationObserver(() => {
            const said = document.querySelector('[data-said]')?.getAttribute('data-said');
            if (said && window.__saids.at(-1) !== said) window.__saids.push(said);
            if (!said && window.__saids.at(-1) !== '-') window.__saids.push('-');
          }).observe(document, { subtree: true, childList: true, attributes: true });
        });
        const sent = [];
        page.on('request', (request) => {
          const body = request.method() === 'POST' ? (request.postData() ?? '') : '';
          const op = /\r\n\r\n(show|hide|up|down|start|options)\r\n/.exec(body)?.[1];
          const draft = /name="[^"]*draft"\r\n\r\n(\d+)\r\n/.exec(body)?.[1];
          if (op !== undefined) sent.push({ op, draft: Number(draft) });
        });
        // Every request held 400 ms before it goes: Playwright's own routing, so the same slow
        // network on every engine (Chromium's network emulation exists on Chromium only; 2.338).
        await page.route('**/*', async (route) => {
          await new Promise((done) => setTimeout(done, 400));
          await route.continue();
        });
        await page.goto(editor('home', '&design=open'));
        const order = () =>
          page
            .locator('section[data-block]')
            .evaluateAll((all) => all.map((s) => s.getAttribute('data-block')));
        const before = await order();
        const textAt = before.indexOf('text-1');
        // A shown block other than the banner and the text, to be hidden (and shown again by a stale window).
        const hideId = await page.locator('section[data-block]').evaluateAll((all) =>
          all
            .filter((s) => !s.hasAttribute('data-hidden'))
            .map((s) => s.getAttribute('data-block'))
            .find((id) => id !== 'banner' && id !== 'text-1'),
        );
        const starting = await page
          .locator('aside.edit-site-design button[data-starting][aria-pressed="false"]')
          .first()
          .getAttribute('data-starting');
        // Five presses, none waiting for the one before: show, hide, move, move, a design choice.
        await bar(page, 'banner').getByRole('button', { name: 'Show' }).click();
        await bar(page, hideId).getByRole('button', { name: 'Hide' }).click();
        await bar(page, 'text-1').getByRole('button', { name: 'Move up' }).click();
        await bar(page, 'text-1').getByRole('button', { name: 'Move up' }).click();
        await page.locator(`aside.edit-site-design button[data-starting="${starting}"]`).click();
        const kept = await shows(
          page,
          ([at, key, hide]) => {
            const ids = [...document.querySelectorAll('section[data-block]')].map(
              (s) => s.dataset.block,
            );
            return (
              ids.indexOf('text-1') === at - 2 &&
              document.querySelector('section[data-block="banner"]:not([data-hidden])') !== null &&
              document.querySelector(`section[data-block="${hide}"][data-hidden="true"]`) !==
                null &&
              document.querySelector(`button[data-starting="${key}"][aria-pressed="true"]`) !== null
            );
          },
          [textAt, starting, hideId],
        );
        const saids = await page.evaluate(() => window.__saids);
        note(
          'quick presses: shown, hidden, moved twice and the design chosen',
          kept,
          `${(await order()).join()} ${saids.join()}`,
        );
        note(
          'quick presses: sent one after another, in the order pressed, each a version on',
          sent.map((s) => s.op).join() === 'show,hide,up,up,start' &&
            sent.every((s, i) => i === 0 || s.draft === sent[i - 1].draft + 1),
          JSON.stringify(sent),
        );
        note(
          'quick presses: no "Someone else changed this page"',
          saids.length > 0 && !saids.includes('changed-since-read'),
          saids.join(),
        );
        // A text typed, then two quick presses: a move and the text's Save; both kept.
        await page.goto(editor('home', '&edit=text-1'));
        await page.locator('form.edit-site-options [name="option-body"]').fill(words);
        sent.length = 0;
        await bar(page, 'banner').getByRole('button', { name: 'Move down' }).click();
        await page.locator('form.edit-site-options button').last().click();
        note(
          'quick presses: the typed text kept behind a move',
          await shows(
            page,
            (text) =>
              document
                .querySelector('section[data-block="text-1"]')
                ?.textContent?.includes(text) === true && window.__saids.at(-1) === 'saved',
            words,
          ),
          JSON.stringify(sent),
        );
        note(
          'quick presses: the move went first, then the text',
          sent.map((s) => s.op).join() === 'down,options',
          JSON.stringify(sent),
        );
        // A second window drawn before this one's save still gets the message.
        const other = await owner(true);
        try {
          await other.page.goto(editor('home'));
          await page.goto(editor('home'));
          note(
            'a save in the first window',
            (await press(page, bar(page, 'banner').getByRole('button', { name: 'Hide' }))) ===
              'saved',
          );
          note(
            'the second window: "Someone else changed this page"',
            (await press(
              other.page,
              bar(other.page, hideId).getByRole('button', { name: 'Show' }),
            )) === 'changed-since-read',
          );
          await other.page.goto(editor('home'));
          note(
            'the second window: its stale press was not saved',
            (await other.page
              .locator(`section[data-block="${hideId}"][data-hidden="true"]`)
              .count()) === 1,
          );
        } finally {
          await other.context.close();
        }
      } finally {
        await context.close();
      }
    },
  );
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Edit site browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Edit site browser check passed: ${checked.length} checks in a real browser.`);
