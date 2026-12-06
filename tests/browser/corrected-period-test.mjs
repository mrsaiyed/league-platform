// A corrected play put in an earlier period (step 2.341, S-392, T-1066, T-1067), in a real
// browser on a made-up world of its own:
// - A scorekeeper tracks a game into its second period (period 1: a foul on home's number
//   3 and a 2-point basket of number 5; period 2: a foul on number 7) and ends it.
// - The owner reopens it, and in the grid adds a foul for number 9 and a 2-point basket for
//   number 11 with "Period of the new plays" set to the first period, saves and ends it
//   again.
// - The public game page's play-by-play has one table a period (no second first-period
//   table): the first period's holds both new plays (two fouls, two baskets, the newest
//   basket's running score 0–4, at the period's end), the second period's holds its one
//   foul and nothing new, so each period's team fouls and score count the plays given it.
// Every wait has a time limit, and a wait that runs out is a failure, never a pass.
// Builds the app first unless given --no-build, so it never runs on an old build.
import {
  addPlayers,
  court,
  league,
  liveGame,
  owner,
  scorekeeper,
  starters,
  trackerPath,
} from './tracker-driver.mjs';
import { buildNext, freePort, launch, startNext, waitFor } from './web-browser-kit.mjs';

/** How long a page may take to answer, or the game to be saved as ended. */
const pageLimit = 20_000;
const endLimit = 20_000;

const words = {
  reason: 'Why it needs correcting (kept in the log, never shown publicly)',
  reopen: 'Reopen to correct',
  edit: 'Edit the box score',
  save: 'Save the changes',
  endAgain: 'End the game again',
  reopened:
    'The game is live again. Correct it with “Edit the box score” below, or on the scoring screen, then tap “End the game again”.',
};

const failures = [];
let checks = 0;
const note = (what, ok, detail = '') => {
  checks += 1;
  if (!ok) failures.push(`${what}${detail === '' ? '' : `: ${detail}`}`);
};
const step = async (what, work) => {
  try {
    await work();
  } catch (error) {
    failures.push(`${what}: ${error instanceof Error ? error.message : String(error)}`);
  }
};

if (!process.argv.includes('--no-build') && !(await buildNext())) {
  console.error('Corrected period browser test: next build failed or took over 10 minutes');
  process.exit(1);
}

const origin = `http://localhost:${await freePort()}`;
const server = startNext(['start', '--port', new URL(origin).port], {
  APP_ENV: 'test',
  PUBLIC_BASE_URL: origin,
});
const gamePage = `/${league}/admin/games/${liveGame}`;
const gridPage = `${gamePage}/edit`;
let browser;

/** A browser signed in as `who` (or signed out), at a laptop's width. */
async function signedIn(who) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  if (who !== null) await context.addCookies([{ ...who, url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(pageLimit);
  page.setDefaultNavigationTimeout(pageLimit);
  return { context, page };
}

/** Opens `address` and throws unless it answers 200. */
async function open(page, address) {
  const answer = await page.goto(`${origin}${address}`);
  if (answer?.status() !== 200) throw new Error(`${address} answered ${answer?.status()}`);
}

/** Home's number `jersey`'s box for one count (`fouls`, `fg2`...), by the box's own name. */
async function homeBox(page, jersey, count) {
  const title = ((await page.locator('h1').first().textContent()) ?? '').trim();
  const home = /^Edit box score: .+ at (.+)$/.exec(title)?.[1];
  if (home === undefined) throw new Error(`the grid's title is “${title}”`);
  const section = page.locator('form[data-tracked-grid] section', {
    has: page.getByRole('heading', { name: home, exact: true }),
  });
  const name = await section.evaluate(
    (element, [number, suffix]) => {
      const row = [...element.querySelectorAll('tbody tr')].find(
        (r) => /\d+/.exec(r.querySelector('th')?.textContent ?? '')?.[0] === number,
      );
      return (
        [...(row?.querySelectorAll('input') ?? [])].find((i) => i.name.endsWith(`-${suffix}`))
          ?.name ?? ''
      );
    },
    [String(jersey), count],
  );
  if (name === '') throw new Error(`no ${count} box for home's #${jersey}`);
  return page.locator(`input[name="${name}"]`);
}

/**
 * The public game page read signed out: each play table as `{ title, rows }`, a row being
 * `{ clock, text, score }`, newest period first. (A final game's board shows no team-foul
 * line, so a period's team fouls are its table's fouls.)
 */
async function publicGame() {
  const { context, page } = await signedIn(null);
  try {
    await open(page, `/${league}/games/${liveGame}`);
    const tables = await page.locator('table.ui-plays').evaluateAll((all) =>
      all.map((table) => ({
        title: table.querySelector('caption')?.textContent?.trim() ?? '',
        rows: [...table.querySelectorAll('tbody tr')].map((row) => ({
          clock: row.children[0]?.textContent?.trim() ?? '',
          text: row.children[1]?.textContent?.trim() ?? '',
          score: row.children[2]?.querySelector('[aria-hidden]')?.textContent?.trim() ?? '',
        })),
      })),
    );
    return tables;
  } finally {
    await context.close();
  }
}

const fouls = (table) => table.rows.filter((r) => r.text.startsWith('Foul on ')).length;
const baskets = (table) => table.rows.filter((r) => r.score !== '').length;

try {
  await waitFor(`${origin}/`, server);
  browser = await launch();
  await addPlayers(origin);

  await step('a scorekeeper tracks two periods and ends the game', async () => {
    const { context, page } = await signedIn(scorekeeper);
    try {
      await open(page, trackerPath());
      const c = court(page);
      await c.open();
      await c.pick('home', starters);
      await c.pick('away', starters);
      await c.play('home', 3, 'foul');
      await c.play('home', 5, 'p2');
      await c.pickPeriod(2);
      await c.play('home', 7, 'foul');
      await c.saved();
      await c.endGame();
      await c.pad.locator('[data-final="saved"]').waitFor({ timeout: endLimit });
    } finally {
      await context.close();
    }
  });

  let before = [];
  await step('before the correction, the public page has one table a period', async () => {
    before = await publicGame();
    note(
      'two play tables, the second period first',
      before.length === 2,
      JSON.stringify(before.map((t) => t.title)),
    );
  });

  const admin = await signedIn(owner);
  const { page } = admin;
  await step('the owner adds a foul and a basket in the first period, and ends it', async () => {
    await open(page, gamePage);
    await page.getByLabel(words.reason).fill('Two plays of the first period were missed');
    await Promise.all([
      page.waitForURL((url) => url.pathname === gamePage, { timeout: pageLimit }),
      page.getByRole('button', { name: words.reopen }).click(),
    ]);
    await page.getByText(words.reopened, { exact: true }).waitFor({ timeout: pageLimit });
    await open(page, gridPage);
    const period = page.locator('[data-grid-period]');
    const offered = await period
      .locator('option')
      .evaluateAll((all) => all.map((o) => [o.value, o.textContent?.trim() ?? '']));
    note(
      'the grid offers each play’s own period, then the two periods played',
      JSON.stringify(offered.map(([value]) => value)) === '["","1","2"]' &&
        offered[1]?.[1] === before[1]?.title &&
        offered[2]?.[1] === before[0]?.title,
      JSON.stringify(offered),
    );
    await (await homeBox(page, 9, 'fouls')).fill('1');
    await (await homeBox(page, 11, 'fg2')).fill('1');
    await period.selectOption('1');
    await page.getByRole('button', { name: words.save }).click();
    await page.locator('[data-grid-saved]').waitFor({ timeout: pageLimit });
    await Promise.all([
      page.waitForURL((url) => url.pathname === gamePage, { timeout: endLimit }),
      page.locator('[data-end-again]').getByRole('button', { name: words.endAgain }).click(),
    ]);
    await page.locator('[data-grid-closed="game-final"]').waitFor({ timeout: pageLimit });
  });
  await admin.context.close();

  await step('the public play-by-play shows the new plays in the first period', async () => {
    const after = await publicGame();
    const titles = after.map((t) => t.title);
    note(
      'still one table a period, the second first and no second first-period table',
      JSON.stringify(titles) === JSON.stringify(before.map((t) => t.title)) &&
        new Set(titles).size === 2,
      JSON.stringify(titles),
    );
    const [last, first] = after;
    if (first === undefined || last === undefined) throw new Error('no two play tables');
    note(
      'the first period holds both fouls and both baskets',
      fouls(first) === 2 && baskets(first) === 2,
      JSON.stringify(first.rows),
    );
    note(
      'the newest play of the first period is the added basket, at its end, 0–4',
      first.rows[0]?.clock === '0:00' && first.rows[0]?.score === '0–4',
      JSON.stringify(first.rows[0]),
    );
    note(
      'the second period holds its one foul and nothing new',
      fouls(last) === 1 && baskets(last) === 0 && last.rows.length === before[0]?.rows.length,
      JSON.stringify(last.rows),
    );
  });
} finally {
  await browser?.close();
  server.child.kill();
}

if (failures.length > 0) {
  console.error(`Corrected period browser test: ${failures.length} failed of ${checks}`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`Corrected period browser test: ${checks} checks passed`);
