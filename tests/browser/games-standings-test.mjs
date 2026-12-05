// Step 2.89's Done test (P4 §3-4, P7 §5.2): a final score and a forfeit entered in the
// admin's games area move the standings a visitor reads, in a real browser at phone width,
// against the web app on its made-up stand-in (APP_ENV=test). Nothing leaves this
// computer; every team, game and person is made up. Builds the app first unless given
// --no-build.
//
// - A visitor reads the standings first. The made-up owner, from the admin's home, taps
//   "Games", opens tonight's Tigers at Lions, types 47 to 51 and makes it final (the two
//   taps of step 2.154). The visitor reads the standings again: the Lions one more game and
//   one more win, the Tigers one more game and one more loss, and the point difference of
//   both moved by exactly the margin typed (4).
// - The owner then records that the Bears forfeit the game at the Tigers in two days. The
//   standings: the Tigers one more win, the Bears one more loss, one more game for each.
// - The numbers compared are the ones this test typed, read from the standings table by its
//   own column headings (GP, W, L, DIFF), never from the game's own page; each step
//   compares with the standings read just before it, so a step that moves nothing fails.
// - The standings page after each change: accessibility checks (T-186) and nothing wider
//   than the phone (A-2).
import { leagueUrl } from '@srleagues/core';
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  openStaffMenu,
  startNext,
  waitFor,
  worldAtNoon,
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

// The made-up games of the first league (apps/web/src/server/stand-in-world-seed.ts).
const finalScoreGame = '01900000-0000-7000-8000-006a00000001'; // Tigers at Lions, tonight
const laterGame = '01900000-0000-7000-8000-006a00000004'; // Bears at Tigers, in two days
const phone = { width: 390, height: 844 };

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
    PUBLIC_BASE_URL: origin,
    LOCAL_NOW: worldAtNoon(),
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

const gameOn = (page, id) => page.locator(`li[id="game-${id}"]`);

/** From the admin's home to the games list, by tapping the admin's own "Games". */
async function openGames(page) {
  await page.goto(`${origin}/north-valley/admin`);
  await openStaffMenu(page);
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/north-valley/admin/games'),
    page
      .getByRole('navigation', { name: 'Admin areas' })
      .locator('a[href="/north-valley/admin/games"]')
      .click(),
  ]);
  await page.getByRole('heading', { level: 1, name: 'Games' }).waitFor();
}

/** Each team's standings row, by the team's own name: its numbers by column heading. */
const standingsRows = (page) =>
  page.evaluate(() => {
    const rows = {};
    for (const table of document.querySelectorAll('table.ui-standings')) {
      const teamHeading = table.querySelector('thead th.ui-team-cell')?.textContent.trim();
      const headers = [...table.querySelectorAll('thead th[scope="col"]')].map((th) =>
        th.textContent.trim(),
      );
      for (const tr of table.querySelectorAll('tbody tr')) {
        const team = tr.querySelector('.ui-team-name')?.textContent.trim() ?? '';
        const cells = [...tr.querySelectorAll('td')].map((td) => td.textContent.trim());
        // The team's own heading is left out: its cell is a <th>, not a <td>.
        const heads = headers.filter((h) => h !== teamHeading);
        if (heads.length !== cells.length) continue;
        rows[team] ??= Object.fromEntries(heads.map((h, i) => [h, Number.parseFloat(cells[i])]));
      }
    }
    return rows;
  });

if (browser) {
  const owner = await browser.newContext({ viewport: phone });
  await owner.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await owner.newPage();
  page.setDefaultTimeout(30_000);
  const visitor = await browser.newContext({ viewport: phone });

  /** The standings as a visitor reads them now, with the page's own checks. */
  const readStandings = async (label) => {
    const view = await visitor.newPage();
    view.setDefaultTimeout(30_000);
    await view.goto(origin + leagueUrl({ slug: 'north-valley' }, 'standings'));
    await view.locator('table.ui-standings').first().waitFor();
    const rows = await standingsRows(view);
    const problems = await accessibilityProblems(view);
    note(`accessibility: the standings ${label}`, problems.length === 0, problems.join('; '));
    const wide = await view.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    note(`the standings ${label}: nothing wider than the phone`, !wide);
    await view.close();
    return rows;
  };

  /** Each column's change for one team between two readings, by heading. */
  const moved = (before, after, team) => {
    const was = before[team];
    const now = after[team];
    if (was === undefined || now === undefined) return null;
    return Object.fromEntries(Object.keys(now).map((c) => [c, now[c] - was[c]]));
  };
  const expectMoves = (label, before, after, team, wanted) => {
    const change = moved(before, after, team);
    const ok =
      change !== null && Object.entries(wanted).every(([column, by]) => change[column] === by);
    note(label, ok, JSON.stringify({ team, change, before: before[team], after: after[team] }));
  };

  let before = {};
  await step('the standings a visitor reads first', async () => {
    before = await readStandings('before any result');
    note(
      'the standings list the Lions, Tigers and Bears',
      ['Lions', 'Tigers', 'Bears'].every((t) => before[t] !== undefined),
      JSON.stringify(Object.keys(before)),
    );
    note(
      'the standings have the columns GP, W, L and DIFF',
      ['GP', 'W', 'L', 'DIFF'].every((c) => c in (before.Lions ?? {})),
      JSON.stringify(before.Lions),
    );
  });

  let afterFinal = {};
  await step('a final score entered on Games moves the standings', async () => {
    await openGames(page);
    const game = gameOn(page, finalScoreGame);
    await game.getByText('Enter the final score').click();
    await game.getByLabel('Score for Tigers').fill('47');
    await game.getByLabel('Score for Lions').fill('51');
    await game.getByRole('button', { name: 'Save final score' }).click();
    await game.locator('[data-question]').waitFor();
    await game.getByRole('button', { name: 'Yes, make it final' }).click();
    await gameOn(page, finalScoreGame).getByRole('status').waitFor();
    note(
      'the final score is saved',
      (await gameOn(page, finalScoreGame).getByRole('status').textContent()) ===
        'Saved: Tigers 47, Lions 51 is final.',
      (await gameOn(page, finalScoreGame).getByRole('status').textContent()) ?? '',
    );
    afterFinal = await readStandings('after the final score');
    expectMoves(
      'the standings count the final as a win for the Lions, by 4 points',
      before,
      afterFinal,
      'Lions',
      { GP: 1, W: 1, L: 0, DIFF: 4 },
    );
    expectMoves(
      'the standings count the final as a loss for the Tigers, by 4 points',
      before,
      afterFinal,
      'Tigers',
      { GP: 1, W: 0, L: 1, DIFF: -4 },
    );
    expectMoves('the final leaves the Bears as they were', before, afterFinal, 'Bears', {
      GP: 0,
      W: 0,
      L: 0,
    });
  });

  await step('a forfeit recorded on Games moves the standings', async () => {
    await openGames(page);
    const game = gameOn(page, laterGame);
    await game.getByText('Forfeit, postpone or cancel').click();
    const forfeit = game.locator('form[data-call-off-act="forfeit"]');
    await forfeit.getByLabel('Team that forfeits').selectOption({ label: 'Bears' });
    await forfeit.getByRole('button', { name: 'Record forfeit' }).click();
    await game.locator('[data-call-off-ask]').waitFor();
    // The question's own guard against a tap that lands too soon (as later-games-test.mjs).
    await page.waitForTimeout(1000);
    await game.getByRole('button', { name: 'Yes, record the forfeit' }).click();
    await page.getByText('Bears forfeited').first().waitFor();
    note('the forfeit is saved', true);
    const afterForfeit = await readStandings('after the forfeit');
    expectMoves(
      'the standings count the forfeit as a win for the Tigers',
      afterFinal,
      afterForfeit,
      'Tigers',
      { GP: 1, W: 1, L: 0 },
    );
    expectMoves(
      'the standings count the forfeit as a loss for the Bears, who forfeited',
      afterFinal,
      afterForfeit,
      'Bears',
      { GP: 1, W: 0, L: 1 },
    );
    expectMoves('the forfeit leaves the Lions as they were', afterFinal, afterForfeit, 'Lions', {
      GP: 0,
      W: 0,
      L: 0,
    });
  });

  await visitor.close();
  await owner.close();
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Games standings browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Games standings browser test passed (${checked.length} checks).`);
