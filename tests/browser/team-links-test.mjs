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

/**
 * Cells a table box's edge cuts, as the viewer sees them: a cell drawn (not see-through)
 * whose one end shows and whose other end is under the edge, or under the column that
 * stays put over the numbers, whichever it is. Read from what the page draws at each end
 * (`elementFromPoint`), not from the page's own rule, so a wrong idea of which column stays
 * put is caught (review of step 2.164, finding 3).
 */
const cutCells = (page) =>
  page.evaluate(() => {
    const cut = [];
    for (const wrap of document.querySelectorAll('main div.ui-table-wrap')) {
      const box = wrap.getBoundingClientRect();
      for (const row of wrap.querySelectorAll('tr')) {
        // Into the middle of the window, up and down only: the box keeps its own scroll.
        const top = row.getBoundingClientRect().top + window.scrollY;
        window.scrollTo(0, top - window.innerHeight / 2);
        for (const cell of row.querySelectorAll(':scope > td, :scope > th')) {
          if (getComputedStyle(cell).opacity === '0') continue;
          const r = cell.getBoundingClientRect();
          if (r.width < 4 || r.height === 0) continue;
          const y = r.top + r.height / 2;
          // An end shows when it is inside the box and no other cell (the one that stays
          // put) is drawn over it; the box's own fade over its edge is not a cell.
          const shows = (x) => {
            if (x < box.left || x > box.right) return false;
            const over = document.elementFromPoint(x, y)?.closest('td, th');
            return over === undefined || over === null || over === cell;
          };
          const ends = [shows(r.left + 1.5), shows(r.right - 1.5)];
          if (ends[0] !== ends[1]) {
            const what = (x) => {
              const at = document.elementFromPoint(x, y);
              return `${at?.tagName}.${at?.className}@${Math.round(x - box.left)}`;
            };
            cut.push(
              `${cell.textContent?.trim()} [${what(r.left + 1.5)} ${what(r.right - 1.5)} w${Math.round(box.width)}]`,
            );
          }
        }
      }
    }
    window.scrollTo(0, 0);
    return cut;
  });

/**
 * The short words over each table of the page that no key line after it spells out: every
 * table the line names (standings, statistics, a player's, a box score, a team's) has one.
 */
const unspelledWords = (page) =>
  page.evaluate(() => {
    const missing = [];
    const keys = [...document.querySelectorAll('main [data-table-key]')];
    for (const table of document.querySelectorAll('main table')) {
      const after = keys.filter(
        (k) => table.compareDocumentPosition(k) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      const spelled = new Set(
        after.flatMap((k) => [...k.querySelectorAll('b')].map((b) => b.textContent?.trim())),
      );
      for (const th of table.querySelectorAll('thead th')) {
        const drawn = th.cloneNode(true);
        for (const hidden of drawn.querySelectorAll('.ui-visually-hidden')) hidden.remove();
        const word = drawn.textContent?.trim() ?? '';
        if (/^[A-Z][A-Z0-9%+]{0,4}$/.test(word) && !spelled.has(word)) missing.push(word);
      }
    }
    return [...new Set(missing)];
  });

const checkKeys = async (page, label) => {
  const tables = await page.locator('main table').count();
  const missing = await unspelledWords(page);
  note(`${label}: has a table`, tables > 0);
  note(
    `${label}: every table's short words are spelled out under it`,
    missing.length === 0,
    missing.join(','),
  );
};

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
      /** One tap that opens a page. */
      const tap = async (locator) => {
        taps += 1;
        await Promise.all([page.waitForEvent('load'), locator.click()]);
      };
      /** One tap that opens the phone's menu, when the page has one to open. */
      const tapMenu = async () => {
        const menu = page.locator('.site-header .site-menu > summary');
        if (!(await menu.isVisible())) return;
        taps += 1;
        await menu.click();
      };

      at = `${width}: the home page's standings`;
      await page.goto(`${origin}/north-valley`);
      await checkKeys(page, `${width}: the home page`);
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
      at = `${width}: the team's page`;
      await checkKeys(page, `${width}: the team's page`);
      // A team whose players' numbers are shown: its table has a key line under it, and the
      // team page's other tables are checked too (checkKeys).
      at = `${width}: a team's statistics table`;
      await page.goto(`${origin}/north-valley/stats`);
      const teamHrefs = await page
        .locator('main a[data-team-link]')
        .evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute('href')))]);
      let tabled = false;
      for (const href of [teamPath, ...teamHrefs].slice(0, 12)) {
        if (tabled) break;
        await page.goto(`${origin}${href}`);
        if ((await page.locator('main .team-stats table').count()) === 0) continue;
        tabled = true;
        await checkKeys(page, `${width}: ${href}`);
        note(
          `${width}: the team's statistics have a key line`,
          (await page.locator('main .team-stats [data-table-key]').count()) > 0,
        );
      }
      note(`${width}: a team's page has a statistics table`, tabled);
      await page.goto(`${origin}${teamPath}`);

      // A game played (with a box score): found first, then reached again by taps only.
      at = `${width}: finding a game of the team with a box score`;
      const gameLinks = await page
        .locator('main a[href*="/games/"]')
        .evaluateAll((links) => links.map((a) => a.getAttribute('href')));
      let boxed = -1;
      for (let i = 0; i < Math.min(gameLinks.length, 8) && boxed < 0; i += 1) {
        await page.goto(`${origin}${gameLinks[i]}`);
        if ((await page.locator('.ui-box-score').count()) > 0) boxed = i;
      }
      note(`${width}: a game of the team has a box score`, boxed >= 0, gameLinks.join(','));

      at = `${width}: home → team → game → statistics → team, by taps`;
      taps = 0;
      await page.goto(`${origin}/north-valley`);
      await tap(page.locator('main .ui-standings a[data-team-link]').first());
      await tap(page.locator('main a[href*="/games/"]').nth(Math.max(boxed, 0)));
      const back = page.locator(`main a[href="${teamPath}"]`);
      note(`${width}: the game page leads back to the team`, (await back.count()) > 0, page.url());
      await checkKeys(page, `${width}: the game page`);
      if (width < 500)
        note(
          `${width}: no column of the game page is cut`,
          (await cutCells(page)).length === 0,
          (await cutCells(page)).join(','),
        );
      await tapMenu();
      await tap(page.locator('.site-header a[href="/north-valley/stats"]:visible').first());
      note(
        `${width}: the menu opens the statistics`,
        new URL(page.url()).pathname === '/north-valley/stats',
        page.url(),
      );
      const statsTeam = page.locator('main a[data-team-link]').first();
      note(`${width}: a team in the statistics is a link`, (await statsTeam.count()) === 1);
      await tap(statsTeam);
      note(`${width}: it opens a team's page`, /\/teams\//.test(new URL(page.url()).pathname));
      note(
        `${width}: home → team → game → statistics → team in six taps or fewer`,
        taps <= 6,
        String(taps),
      );

      at = `${width}: the statistics page`;
      await page.goto(`${origin}/north-valley/stats`);
      await checkKeys(page, `${width}: the statistics page`);
      if (width < 500) {
        // A column the edge cuts is hidden by look only (review finding 2): its sort button
        // is still reached by Tab, and its number is still in the accessibility tree.
        let probed = false;
        for (const narrow of [width, 320]) {
          await page.setViewportSize({ width: narrow, height: 844 });
          const wraps = await page.locator('main div.ui-table-wrap').all();
          for (const wrap of wraps) {
            for (let x = 0; x < 600 && !probed; x += 13) {
              await wrap.evaluate((w, to) => w.scrollTo(to, 0), x);
              await page.waitForTimeout(80);
              probed = await wrap.evaluate((w) => {
                // A cut heading and the drawn heading before it, which is not cut.
                const drawnBefore = (th) => {
                  let at = th.previousElementSibling;
                  while (at !== null && getComputedStyle(at).display === 'none')
                    at = at.previousElementSibling;
                  return at;
                };
                const cutHead = [...w.querySelectorAll('thead th[data-cut]')].find((th) =>
                  drawnBefore(th)?.matches(':not([data-cut])'),
                );
                const head = cutHead?.querySelector('button');
                const cell = w.querySelector('tbody td[data-cut]');
                if (head === null || head === undefined || cell === null) return false;
                head.setAttribute('data-probe', '');
                drawnBefore(cutHead)?.setAttribute('data-probe-before', '');
                cell.parentElement?.setAttribute('data-probe-row', '');
                return true;
              });
            }
            if (probed) break;
          }
          if (probed) break;
        }
        note(`${width}: scrolling the statistics cuts a column`, probed);
        if (probed) {
          const row = page.locator('[data-probe-row]');
          const cells = await row.evaluate(
            (r) =>
              [...r.querySelectorAll(':scope > td, :scope > th')].filter(
                (c) => getComputedStyle(c).display !== 'none',
              ).length,
          );
          const read = ((await row.ariaSnapshot()).match(/^\s*- (cell|rowheader)\b/gm) ?? [])
            .length;
          note(
            `${width}: a cut number is still in the accessibility tree`,
            read === cells,
            `${read} of ${cells}`,
          );
          // From the heading before it, one Tab: a heading hidden from the keyboard is skipped.
          await page.evaluate(() =>
            document
              .querySelector('[data-probe-before]')
              ?.querySelector('button')
              ?.focus({ preventScroll: true }),
          );
          await page.keyboard.press('Tab');
          const reached = await page.evaluate(
            () => document.activeElement?.hasAttribute('data-probe') === true,
          );
          const landed = await page.evaluate(
            () =>
              `${document.activeElement?.tagName} ${document.activeElement?.textContent?.trim()} from ${document.querySelector('[data-probe-before]')?.textContent?.trim()} to ${document.querySelector('[data-probe]')?.textContent?.trim()}`,
          );
          note(`${width}: Tab reaches a cut heading's sort button`, reached, landed);
        }
      }
      await page.setViewportSize({ width, height });
      const player = page.locator('main a[href*="/players/"]').first();
      if ((await player.count()) > 0) {
        at = `${width}: a player's page`;
        await page.goto(`${origin}${await player.getAttribute('href')}`);
        await checkKeys(page, `${width}: a player's page`);
      }

      at = `${width}: the standings page`;
      await page.goto(`${origin}/north-valley/standings`);
      await checkKeys(page, `${width}: the standings page`);
      const heads = (await page.locator('main .ui-standings thead').allInnerTexts()).join(' ');
      note(`${width}: the standings say Place`, /\bPLACE\b/i.test(heads), heads);
      note(`${width}: never Seed or PF`, !/\bSEED\b|\bPF\b/i.test(heads), heads);
      note(
        `${width}: a team in the standings is a link`,
        (await page.locator('main .ui-standings a[data-team-link]').count()) > 0,
      );
      if (width < 500) {
        // Every few pixels of scroll, no number shows only in part: at the box's far edge or
        // under the team's name that stays put (after the Place, review finding 3).
        const wrap = page.locator('main div.ui-table-wrap').first();
        const most = await wrap.evaluate((w) => w.scrollWidth - w.clientWidth);
        const seen = [];
        for (let x = 0; x <= most; x += 7) {
          await wrap.evaluate((w, to) => w.scrollTo(to, 0), x);
          await page.waitForTimeout(60);
          const cut = await cutCells(page);
          if (cut.length > 0) seen.push(`${x}px: ${cut.join(',')}`);
        }
        note(
          `${width}: no standings column is cut, however far scrolled`,
          seen.length === 0,
          seen.slice(0, 4).join(' | '),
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
