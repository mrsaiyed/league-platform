// Team names lead to the team, and every table says what its short words mean (step 2.164),
// at a phone's width and a desktop's: one tap on a team in the home page's standings opens
// its page; home → team → game → statistics → team in six taps or fewer; the line under a
// table spells out its short words; the standings say "Place" and "PS", never "Seed" or
// "PF"; and on a phone no column is cut by its box's edge (T-794). Made-up data only.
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

let built = true;
if (!process.argv.includes('--no-build')) {
  built = await buildNext();
  if (!built) failures.push('next build failed or took over 10 minutes');
}

/** Cells (other than a row's name) that a table box's edge cuts, as the viewer sees them. */
const cutCells = (page) =>
  page.evaluate(() => {
    const cut = [];
    for (const wrap of document.querySelectorAll('div.ui-table-wrap')) {
      const box = wrap.getBoundingClientRect();
      for (const cell of wrap.querySelectorAll('td, th')) {
        if (cell.matches('tr > :first-child') || getComputedStyle(cell).visibility === 'hidden')
          continue;
        const name = cell.parentElement?.firstElementChild?.getBoundingClientRect();
        const start = Math.max(box.left, name?.right ?? box.left);
        const r = cell.getBoundingClientRect();
        if (r.width === 0) continue;
        if (
          (r.left < start - 0.5 && r.right > start + 0.5) ||
          (r.right > box.right + 0.5 && r.left < box.right - 0.5)
        )
          cut.push(cell.textContent?.trim() ?? '');
      }
    }
    return cut;
  });

if (built) {
  const origin = `http://localhost:${await freePort()}`;
  const port = new URL(origin).port;
  const server = startNext(['start', '--port', port], { APP_ENV: 'test', PUBLIC_BASE_URL: origin });
  let browser;
  let at = 'starting';
  try {
    await waitFor(`${origin}/`, server);
    browser = await launch();
    for (const [width, height] of [
      [390, 844],
      [1280, 900],
    ]) {
      const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
      page.setDefaultTimeout(60_000);
      let taps = 0;
      const tap = async (locator) => {
        taps += 1;
        await Promise.all([page.waitForEvent('load'), locator.click()]);
      };

      at = `${width}: the home page's standings`;
      await page.goto(`${origin}/north-valley`);
      const homeTeam = page.locator('main .ui-standings a[data-team-link]').first();
      note(
        `${width}: a team in the home page's standings is a link`,
        (await homeTeam.count()) === 1,
      );
      const teamName = (await homeTeam.innerText()).trim();
      await tap(homeTeam);
      const teamPath = new URL(page.url()).pathname;
      note(`${width}: one tap opens the team's page`, /\/teams\//.test(teamPath), teamPath);
      note(
        `${width}: it is that team's page`,
        (await page.locator('h1').innerText()).includes(teamName),
      );

      at = `${width}: team → game → back to the team`;
      // A game played (with a box score): the team page lists its results before what is to come.
      const games = page.locator('main a[href*="/games/"]');
      const count = await games.count();
      await tap(games.nth(0));
      for (
        let i = 1;
        i < Math.min(count, 8) && (await page.locator('.ui-box-score').count()) === 0;
        i += 1
      ) {
        await page.goto(`${origin}${teamPath}`);
        await page.locator('main a[href*="/games/"]').nth(i).click();
        await page.waitForLoadState('load');
      }
      note(
        `${width}: a game of the team has a box score`,
        (await page.locator('.ui-box-score').count()) > 0,
        page.url(),
      );
      const back = page.locator(
        `main a[data-team-link][href="${teamPath}"], main a[href="${teamPath}"]`,
      );
      note(`${width}: the game page leads back to the team`, (await back.count()) > 0, page.url());
      const keys = await page.locator('[data-table-key]').allInnerTexts();
      note(
        `${width}: a box score spells out its short words`,
        keys.some((k) => /PTS\s*Points/.test(k)),
        keys.join(' | '),
      );
      if (width < 500)
        note(
          `${width}: no column of the game page is cut`,
          (await cutCells(page)).length === 0,
          (await cutCells(page)).join(','),
        );

      at = `${width}: statistics → team`;
      await page.goto(`${origin}/north-valley/stats`);
      taps += 1;
      const statsTeam = page.locator('main a[data-team-link]').first();
      note(`${width}: a team in the statistics is a link`, (await statsTeam.count()) === 1);
      await tap(statsTeam);
      note(`${width}: it opens a team's page`, /\/teams\//.test(new URL(page.url()).pathname));
      note(
        `${width}: home → team → game → statistics → team in six taps or fewer`,
        taps <= 6,
        String(taps),
      );

      at = `${width}: the standings page`;
      await page.goto(`${origin}/north-valley/standings`);
      const heads = (await page.locator('main .ui-standings thead').allInnerTexts()).join(' ');
      note(`${width}: the standings say Place`, /\bPLACE\b/i.test(heads), heads);
      note(`${width}: never Seed or PF`, !/\bSEED\b|\bPF\b/i.test(heads), heads);
      const standingKeys = (await page.locator('main [data-table-key]').allInnerTexts()).join(' ');
      const shortHeads = heads
        .split(/\s+/)
        .filter((w) => /^[A-Z0-9]{1,4}$/.test(w) && w !== 'TEAM');
      const unspelled = shortHeads.filter(
        (w) => !new RegExp(`(^|\\s)${w}\\s+[A-Za-z]`).test(standingKeys),
      );
      note(
        `${width}: every short word of the standings is spelled out`,
        unspelled.length === 0,
        unspelled.join(','),
      );
      note(
        `${width}: a team in the standings is a link`,
        (await page.locator('main .ui-standings a[data-team-link]').count()) > 0,
      );
      if (width < 500) {
        note(
          `${width}: no standings column is cut`,
          (await cutCells(page)).length === 0,
          (await cutCells(page)).join(','),
        );
        const wrap = page.locator('main div.ui-table-wrap').first();
        await wrap.evaluate((w) => w.scrollBy(23, 0));
        await page.waitForTimeout(300);
        note(
          `${width}: none is cut once scrolled`,
          (await cutCells(page)).length === 0,
          (await cutCells(page)).join(','),
        );
      }
      await page.context().close();
    }
  } catch (error) {
    failures.push(`${at}: ${whatWentWrong(error)}`);
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`team-links: ${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`team-links: ${checked.length} checks passed.`);
