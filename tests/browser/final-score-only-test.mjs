// Step 2.291's Done test (P7 §5.2, S-285, S-293): a league whose sport has no tracker shows
// schedule, results and standings only. The made-up North Valley starts not set up
// (LOCAL_NOT_SET_UP), and its public pages still show first. Its owner chooses Soccer on
// the set-up's first screen (its decided games: asked first, "Use these settings"). The
// made-up scorekeeper then finds "Enter the final score" on My games, for tonight's game and
// for the game under way, and no "Live"; on Games types 1-1 for tonight's game and makes it
// final. The standings show the draw and its one point. No page offers live scoring, a box
// score, Stats or Leaders. With scripts off at 390 wide. Pages are found by their own
// marks; no check passes on a timeout.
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
const league = 'north-valley';
const at = (path) => `${origin}/${league}${path}`;
const hexId = (head, n) => `01900000-0000-7000-8000-${head}${n.toString(16).padStart(8, '0')}`;
// This week's round (stand-in-world-seed.ts): tonight's game, and one under way.
const tonight = hexId('006a', 1); // Tigers at Lions
const underWay = hexId('006a', 2); // Bears at Hawks

if (built) {
  server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    LOCAL_NOT_SET_UP: league,
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server, [
      { address: `/${league}/admin`, cookie: 'srl_session=local-owner-token' },
    ]);
    browser = await launch();
  });
}

const as = async (token) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  if (token !== undefined) {
    await context.addCookies([{ name: 'srl_session', value: token, url: origin }]);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  return page;
};
const tap = async (page, locator) => {
  await Promise.all([page.waitForEvent('load', limit), locator.click(limit)]);
};
const mainText = async (page) =>
  (await page.locator('main').first().innerText(limit)).replace(/\s+/g, ' ');
const fits = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
/** Whether the page offers live scoring, a box score, Stats or Leaders anywhere. */
const offersNumbers = async (page) => {
  const found = [];
  if ((await page.locator('[data-way="live"], [data-way="fill"]').count()) > 0) found.push('a way');
  if ((await page.locator(`a[href*="/${league}/score/"]`).count()) > 0) found.push('the tracker');
  if ((await page.locator(`a[href*="/${league}/stats"]`).count()) > 0) found.push('Stats');
  const words = (await page.locator('body').innerText(limit)).replace(/\s+/g, ' ');
  for (const said of ['Fill in stats', 'Box score', 'Leaders']) {
    if (new RegExp(`\\b${said}\\b`).test(words)) found.push(said);
  }
  return found;
};
/** The standings table's cells by column, in the row of one team. */
const rowOf = async (page, team) =>
  page.evaluate((name) => {
    for (const table of document.querySelectorAll('main table')) {
      const heads = [...table.querySelectorAll('thead th')].map((th) =>
        (th.querySelector('abbr')?.textContent ?? th.textContent ?? '').trim(),
      );
      for (const tr of table.querySelectorAll('tbody tr')) {
        if (!(tr.textContent ?? '').includes(name)) continue;
        const cells = [...tr.children].map((td) => (td.textContent ?? '').trim());
        return Object.fromEntries(heads.map((h, i) => [h, cells[i]]));
      }
    }
    return null;
  }, team);

if (browser !== undefined) {
  const visitor = await as(undefined);
  let before = null;
  await step('a league not set up shows its public pages', async () => {
    const answer = await visitor.goto(at('/standings'), limit);
    note('not set up: its standings answer', answer?.status() === 200, String(answer?.status()));
    before = await rowOf(visitor, 'Lions');
    note('not set up: the standings show the Lions', before !== null);
  });

  const owner = await as('local-owner-token');
  await step('the owner chooses Soccer', async () => {
    await owner.goto(at('/admin/settings/setup?step=type'), limit);
    await owner.locator('[data-setup-sport] select[name="sport"]').selectOption('soccer', limit);
    await owner.locator('[data-choice="recreational"] input').check(limit);
    await tap(owner, owner.getByRole('button', { name: 'Next', exact: true }));
    note(
      'soccer: asks first (decided games)',
      (await owner.locator('[data-setup-ask]').count()) === 1,
    );
    await tap(owner, owner.getByRole('button', { name: 'Use these settings', exact: true }));
    const screen = await owner
      .locator('form.league-setup-form')
      .first()
      .getAttribute('data-setup-step', limit);
    note('soccer: saved and on to the next screen', screen === 'place', String(screen));
  });

  const scorer = await as('local-scorekeeper-token');
  await step('My games offers the final score only', async () => {
    await scorer.goto(at('/admin'), limit);
    note('My games: no "Live"', (await scorer.locator('[data-way="live"]').count()) === 0);
    for (const [label, id] of [
      ['tonight', tonight],
      ['the game under way', underWay],
    ]) {
      const enter = scorer.locator(`a[href$="/${league}/admin/games#game-${id}"]`);
      note(
        `My games: "Enter the final score" for ${label}`,
        (await enter.count()) === 1 &&
          (await enter.innerText(limit)).trim() === 'Enter the final score',
      );
    }
    note('My games: 390 wide fits', await fits(scorer));
  });

  await step('the scorekeeper enters 1-1', async () => {
    await scorer.goto(at(`/admin/games#game-${tonight}`), limit);
    const row = () => scorer.locator(`[id="game-${tonight}"]`);
    note(
      'Games: no way to score live or fill in stats',
      (await offersNumbers(scorer)).length === 0,
      (await offersNumbers(scorer)).join(', '),
    );
    await row().getByText('Enter the final score').click(limit);
    await row().locator('input[name=awayScore]').fill('1', limit);
    await row().locator('input[name=homeScore]').fill('1', limit);
    await tap(scorer, row().getByRole('button', { name: 'Save final score' }));
    await tap(scorer, row().getByRole('button', { name: 'Yes, make it final' }));
    note(
      'Games: tonight is final',
      /final/i.test(await row().innerText(limit)),
      await row().innerText(limit),
    );
    note(
      'Games: still no box score after',
      (await offersNumbers(scorer)).length === 0,
      (await offersNumbers(scorer)).join(', '),
    );
    await scorer.goto(at(`/admin/games/${tonight}`), limit);
    note(
      "the game's own admin page has no grid",
      (await scorer.locator('input[name^="stat"], table').count()) === 0 &&
        !(await mainText(scorer)).includes('Box score'),
      (await mainText(scorer)).slice(0, 300),
    );
    const grid = await scorer.goto(at(`/admin/games/${underWay}/edit`), limit);
    note('the tracked grid is not found', grid?.status() === 404, String(grid?.status()));
  });

  await step('the public pages', async () => {
    await visitor.goto(at('/standings'), limit);
    const lions = await rowOf(visitor, 'Lions');
    const tigers = await rowOf(visitor, 'Tigers');
    note(
      'standings: the draw is a tie for both',
      lions?.['T'] === String(Number(before?.['T'] ?? 0) + 1) &&
        tigers?.['T'] !== undefined &&
        Number(tigers['T']) >= 1,
      JSON.stringify({ before, lions, tigers }),
    );
    note(
      'standings: the draw is worth its point',
      lions?.['TP'] !== undefined && Number(lions['TP']) >= 1,
      JSON.stringify(lions),
    );
    note('standings: 390 wide fits', await fits(visitor));
    for (const [label, path] of [
      ['home', ''],
      ['schedule', '/schedule'],
      ['standings', '/standings'],
      ["tonight's game", `/games/${tonight}`],
      ['the game under way', `/games/${underWay}`],
    ]) {
      await visitor.goto(at(path), limit);
      const found = await offersNumbers(visitor);
      note(
        `${label}: no live scoring, box score, Stats or Leaders`,
        found.length === 0,
        found.join(', '),
      );
    }
    await visitor.goto(at(`/games/${tonight}`), limit);
    note(
      "tonight's game: its final score only",
      (await mainText(visitor)).includes('Only the final score was recorded for this game.'),
    );
    const stats = await visitor.goto(at('/stats'), limit);
    note('Statistics: not found', stats?.status() === 404, String(stats?.status()));
  });
  await visitor.context().close();
  await owner.context().close();
  await scorer.context().close();
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Final score only browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Final score only browser check passed: ${checked.length} checks in a real browser.`);
