// Step 2.337: walk docs/operations/walk-moving-faraj.md in a real browser at 390 wide, as
// docs/build/handover/association-side/walk.mjs walks the association's page. The export is
// the made-up one of shoot.mjs (every team and person invented, T-201), with three made-up
// additions so every step has something to show: one scored game ruled a forfeit (step 11),
// one old game's play by play (step 12), one award name that matches nobody (step 9) and the
// old site's About text, Description and Instagram address (steps 2 and 10).
// Run from the repository after `npm run build:web`:
//   node docs/build/handover/faraj-side/walk.mjs [folder]
// Each numbered step prints "as written" or "differs: what was seen" and keeps a picture in
// the folder (default .local/walk-faraj/, git-ignored).
import fs from 'node:fs';
import path from 'node:path';
import {
  answerNameScreen,
  freePort,
  launch,
  openStaffMenu,
  startNext,
  waitFor,
} from '../../../../tests/browser/web-browser-kit.mjs';
import { franchises, people, tables as madeUp } from './made-up-export.mjs';

const out = path.resolve(process.argv[2] ?? '.local/walk-faraj');
fs.mkdirSync(out, { recursive: true });
const tables = structuredClone(madeUp);
const [season1, season2] = tables.seasons;
const gamesOf = (s) => tables.games.filter((g) => g.season_id === s.id);
// Step 11: a scored game of the current season ruled a forfeit against its away team.
const forfeit = gamesOf(season2)[0];
forfeit.forfeit_team_id = forfeit.away_team_id;
const playerOf = (teamId, k) =>
  tables.players.find(
    (p) => p.id === tables.rosters.filter((r) => r.team_id === teamId)[k].player_id,
  );
const forfeitPlayer = playerOf(forfeit.away_team_id, 0);
// Step 12: an old season's game with a few plays, in the shape the old tracker saves.
const oldGame = gamesOf(season1)[0];
const [h1, h2, a1] = [
  playerOf(oldGame.home_team_id, 0),
  playerOf(oldGame.home_team_id, 1),
  playerOf(oldGame.away_team_id, 0),
];
const stamp = (n) => ({ period: 1, clock: 1200 - n * 10, elapsed: n * 10, at: n * 1000 });
tables.game_logs = [
  {
    game_id: oldGame.id,
    log: {
      version: 1,
      names: { [h1.id]: h1.name, [h2.id]: h2.name, [a1.id]: a1.name },
      events: [
        { type: 'score', teamId: oldGame.home_team_id, playerId: h1.id, points: 2, ...stamp(1) },
        { type: 'score', teamId: oldGame.away_team_id, playerId: a1.id, points: 3, ...stamp(2) },
        { type: 'foul', teamId: oldGame.home_team_id, playerId: h2.id, ...stamp(3) },
        { ...stamp(4), type: 'period', period: 2 },
        { type: 'score', teamId: oldGame.home_team_id, playerId: h2.id, points: 1, ...stamp(5) },
      ],
    },
  },
];
// Step 9: one weekly award given to a name that matches nobody.
tables.awards.find((a) => a.season_id === season2.id).akhlaq = 'Nobody Madeupmatch';
tables.content_blocks.push(
  {
    id: '00000000-0000-4000-8000-0000000009a1',
    key: 'about_intro',
    value: 'A made-up league of made-up teams.',
    season_id: season2.id,
  },
  {
    id: '00000000-0000-4000-8000-0000000009a2',
    key: 'about_text',
    value: 'Made-up words about a made-up league.',
    season_id: season2.id,
  },
  {
    id: '00000000-0000-4000-8000-0000000009a3',
    key: 'instagram_url',
    value: 'https://example.com/made-up',
    season_id: season2.id,
  },
);
// The old site's rows all carry an id; the pictures' made-up settings rows have none.
tables.content_blocks.forEach((row, i) => {
  row.id ??= `00000000-0000-4000-8000-0000000008${String(i).padStart(2, '0')}`;
});
const exportFile = path.join(out, 'faraj_data.json');
fs.writeFileSync(exportFile, JSON.stringify({ tables: { ...tables, people, franchises } }));
const reportFile = path.join(out, 'transfer-report.txt');
fs.rmSync(reportFile, { force: true });

const origin = `http://127.0.0.1:${await freePort()}`;
const server = startNext(['start', '--port', new URL(origin).port, '--hostname', '127.0.0.1'], {
  APP_ENV: 'test',
  LOCAL_DATA: 'made-up-database',
  LOCAL_SOURCE_EXPORT: exportFile,
  PUBLIC_BASE_URL: origin,
});
const slug = 'practice-transfer';
const results = [];
let browser;
let page;
let seen = [];
const squash = (s) => s.replace(/\s+/g, ' ');
const mainText = async () =>
  squash(
    await page
      .locator('main')
      .innerText()
      .catch(() => ''),
  );
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
// A quoted word missing is noted, and the walk goes on: a person would read on.
const must = async (...words) => {
  for (const w of words) {
    const found = await page
      .waitForFunction(
        (x) => document.body.innerText.replace(/\s+/g, ' ').toLowerCase().includes(x.toLowerCase()),
        w,
        { timeout: 5000 },
      )
      .then(
        () => true,
        () => false,
      );
    if (!found) seen.push(`"${w}" is not on the screen (${page.url().replace(origin, '')})`);
  }
};
const inText = (text, ...words) => {
  for (const w of words) if (!text.includes(w)) seen.push(`"${w}" is not there`);
};
const sideways = async (label) => {
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  if (wide) seen.push(`${label} scrolls sideways at 390`);
};
const go = async (pathname) => {
  const r = await page.goto(`${origin}${pathname}`);
  if (!r || r.status() >= 400) throw new Error(`${pathname} answered ${r?.status()}`);
};
const tap = async (name, scope = page) => {
  const target = scope
    .getByRole('link', { name, exact: true })
    .or(scope.getByRole('button', { name, exact: true }))
    .first();
  await target.click({ timeout: 15_000 }).catch(async () => {
    throw new Error(
      `no "${name}" to tap on ${page.url().replace(origin, '')}: ${(await mainText()).slice(0, 600)}`,
    );
  });
  await page.waitForLoadState('load');
};
// An Edit site button, and wait until the draft has moved on (each press saves a new draft).
const draftOf = () => page.locator('input[name=draft]').first().getAttribute('value');
const press = async (name, scope = page) => {
  const before = await draftOf();
  await tap(name, scope);
  await page
    .waitForFunction(
      (b) => document.querySelector('input[name=draft]')?.getAttribute('value') !== b,
      before,
      { timeout: 20_000 },
    )
    .catch(async () => {
      throw new Error(
        `"${name}" saved nothing: ${await page
          .locator('[data-said]')
          .first()
          .getAttribute('data-said')
          .catch(() => 'nothing said')}`,
      );
    });
};
const area = async (name) => {
  await openStaffMenu(page);
  await page.getByRole('link', { name, exact: true }).first().click();
  await page.waitForLoadState('load');
};
const step = async (n, label, run) => {
  seen = [];
  try {
    await run();
    results.push(`${n}. ${label}: ${seen.length ? `differs: ${seen.join('; ')}` : 'as written'}`);
  } catch (error) {
    results.push(`${n}. ${label}: differs: ${String(error.message).slice(0, 1500)}`);
    seen.push('stopped');
  }
  await shot(`step-${String(n).padStart(2, '0')}`).catch(() => {});
  if (seen.length) fs.writeFileSync(path.join(out, `step-${n}.txt`), await mainText());
};
const seasonTabs = async (label) => {
  await must('Regular season', 'Playoffs', 'All');
  await sideways(label);
};

try {
  await waitFor(`${origin}/`, server);
  // The report and "The site is ready." come once the start's work is done.
  const until = Date.now() + 120_000;
  while (Date.now() < until && !fs.existsSync(reportFile))
    await new Promise((r) => setTimeout(r, 1000));
  await new Promise((r) => setTimeout(r, 3000));
  browser = await launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const said = server.output();
  fs.writeFileSync(path.join(out, 'server-output.txt'), said);

  await step(1, 'start the practice site', async () => {
    inText(said, 'Transferred league ready (a draft only its owner sees)', `${origin}/${slug}`);
    if (!said.includes('The site is ready.'))
      seen.push('the window never says "The site is ready."');
    if (/Edge Runtime/.test(said)) seen.push('an "Edge Runtime" warning');
    if (/had an error/.test(said)) seen.push('a "had an error" line');
    if (!fs.existsSync(reportFile)) seen.push('no transfer-report.txt beside the export');
  });
  await step(2, 'read the transfer report', async () => {
    const report = fs.existsSync(reportFile) ? fs.readFileSync(reportFile, 'utf8') : said;
    if (
      !report
        .trimStart()
        .startsWith('The transfer ran. The league is still unpublished: nothing was published.')
    )
      seen.push(`the report starts: ${report.slice(0, 120)}`);
    inText(report, 'Made: ', 'Already there', 'Skipped', 'Opened ');
    inText(report, "The old site's text, in your league's own words");
    inText(report, "Your site's starting pages (Admin → Edit site):");
  });
  await step(3, 'sign in as the owner', async () => {
    await go('/signin/made-up-people');
    await must('Be a made-up person');
    const person = page.locator('li[data-made-up-person]').filter({ hasText: 'Practice Owner' });
    const be = person.getByRole('button').first();
    const words = (await be.innerText()).trim();
    if (!words.startsWith('Be ')) seen.push(`the button says "${words}", not "Be …"`);
    await be.click();
    await page.waitForURL((u) => u.pathname !== '/signin/made-up-people');
    if (new URL(page.url()).pathname === '/signup/password') {
      await page.getByLabel('Password').fill('a made-up chosen password');
      await page.getByRole('button', { name: 'Save and sign in' }).click();
      await page.waitForURL((u) => u.pathname !== '/signup/password');
      await answerNameScreen(page, 'Made-up', 'Owner');
    }
    await go('/account');
    await must('Your account', 'Your leagues', 'Practice Transfer');
    await sideways('account');
  });
  await step(4, 'the site beside the old one', async () => {
    // A visitor (nobody signed in) already sees the published home and Awards.
    const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const v = await visitor.newPage();
    for (const p of ['', '/awards']) {
      const r = await v.goto(`${origin}/${slug}${p}`);
      // The league is a draft: a visitor sees nothing until it is published (page mended).
      if (r?.status() !== 404) seen.push(`a visitor gets ${r?.status()} at /${slug}${p}`);
    }
    await visitor.close();
    await go(`/${slug}`);
    await must('Awards', 'Practice Season 2');
    await sideways('home');
    await shot('step-04-home');
    await openStaffMenu(page).catch(() => {});
    await page.getByRole('link', { name: 'Awards', exact: true }).first().click();
    await page.waitForLoadState('load');
    await must('Season awards');
    await sideways('awards');
  });
  const editor = async () => {
    await go('/account');
    const row = page.locator('ul.my-leagues > li').filter({ hasText: 'Practice Transfer' });
    await row.getByRole('link', { name: 'Admin' }).click();
    await page.waitForURL(/\/admin/);
    await area('Edit site');
  };
  const bar = (id) => page.locator(`section[data-block="${id}"]`).first();
  await step(5, 'Edit site: change the trophy', async () => {
    await editor();
    await must(
      'Your changes are a draft. Visitors see your site as it is until you press Publish.',
    );
    await tap('Home');
    for (const w of ['Edit', 'Move up', 'Move down', 'Hide', 'Remove'])
      if (
        (await page
          .getByRole('button', { name: w, exact: true })
          .or(page.getByRole('link', { name: w, exact: true }))
          .count()) === 0
      )
        seen.push(`no block has "${w}"`);
    const ids = await page
      .locator('section[data-block]')
      .evaluateAll((s) => s.map((e) => e.getAttribute('data-block')));
    const trophy = ids.find((id) => id.startsWith('trophy'));
    const hiddenIds = await page
      .locator('section[data-block][data-hidden="true"]')
      .evaluateAll((s) => s.map((e) => e.getAttribute('data-block')));
    console.log(`Home's blocks: ${ids.join(', ')}; hidden: ${hiddenIds.join(', ')}`);
    // The old site's home had no leaders, games to come or closing call: hidden (page mended).
    if (hiddenIds.join() !== 'upcoming,leaders,call')
      seen.push(`hidden from the start: ${hiddenIds.join(', ')}`);
    if (!trophy) throw new Error(`no trophy block on Home (blocks: ${ids.join(', ')})`);
    if (ids.indexOf(trophy) < ids.findIndex((id) => id.startsWith('season-awards')))
      seen.push(`the trophy comes before the season's awards (${ids.join(', ')})`);
    await tap('Edit', bar(trophy));
    await must('A list', 'Banners on a wall');
    const radio = page.getByRole('radio', { name: 'Banners on a wall' });
    if ((await radio.count()) > 0) await radio.first().check();
    else
      await page
        .locator('select:has(option:text-is("Banners on a wall"))')
        .first()
        .selectOption({ label: 'Banners on a wall' });
    await shot('step-05-edit');
    await press('Save');
    await must('Saved to the draft.');
    if ((await page.locator('[data-trophy="banner-wall"]').count()) === 0)
      seen.push('the trophy is not drawn as banners on a wall');
    await press('Move up', bar(trophy));
    await must('Saved to the draft.');
    const last = ids.filter((id) => id !== trophy && !hiddenIds.includes(id)).at(-1);
    await press('Hide', bar(last));
    await page.locator(`section[data-block="${last}"][data-hidden="true"]`).waitFor();
    await must('Hidden: visitors do not see it');
    await press('Show', bar(last));
    if ((await page.locator(`section[data-block="${last}"][data-hidden="true"]`).count()) > 0)
      seen.push('"Show" did not bring the block back');
    // "Leading the way" is on Home, hidden: "Show" puts it on (it leads with points).
    await press('Show', bar('leaders'));
    await must('Leading the way', 'Points');
    await sideways('Edit site');
  });
  const background = '#14304a';
  await step(6, 'Edit site: change the background', async () => {
    await tap('Design');
    await must('Light or dark', 'Colors', 'Corners', 'Cards', 'Background of the page');
    await page.getByLabel('Background of the page').fill(background);
    await shot('step-06-design');
    await press('Save the design');
    const drawn = await page
      .locator('[data-design-background]')
      .first()
      .getAttribute('data-design-background');
    if (drawn?.toLowerCase() !== background)
      seen.push(
        `the page beside the panel is drawn in ${drawn}, not ${background} (its box now holds ${await page
          .locator('input[name=color-background]')
          .inputValue()}): said ${await page
          .locator('[data-said]')
          .first()
          .getAttribute('data-said')
          .catch(() => 'nothing')}; ${squash(
          await page
            .locator('.edit-site-design')
            .innerText()
            .catch(() => ''),
        ).slice(0, 500)}`,
      );
    await sideways('the Design panel');
  });
  await step(7, 'publish', async () => {
    await editor();
    await tap('Publish');
    await must('Published. Visitors now see these pages.');
    // Another window of the owner's: a visitor sees nothing while the league is a draft.
    const visitor = await browser.newContext({
      viewport: { width: 390, height: 844 },
      storageState: await page.context().storageState(),
    });
    const v = await visitor.newPage();
    await v.goto(`${origin}/${slug}`);
    if ((await v.locator('[data-trophy="banner-wall"]').count()) === 0)
      seen.push('the public home has not the banners on a wall');
    if (!(await v.content()).toLowerCase().includes(background))
      seen.push('the public home is not in the new background');
    await visitor.close();
  });
  await step(8, 'playoffs and the bracket', async () => {
    await go(`/${slug}`);
    await must('Bracket', 'Playoffs', 'Semifinal 1', 'Semifinal 2', 'Final');
    await go(`/${slug}/standings`);
    await must('Regular season');
    await sideways('standings');
    await go(`/${slug}/stats`);
    await seasonTabs('stats');
    await go(`/${slug}/teams`);
    await page.locator(`main a[href^="/${slug}/teams/"]`).first().click();
    await page.waitForLoadState('load');
    await seasonTabs('a team');
    await page.locator(`main a[href^="/${slug}/players/"]`).first().click();
    await page.waitForLoadState('load');
    await seasonTabs('a player');
    await shot('step-08-player');
    await go(`/${slug}/admin`);
    await area('Schedule');
    await must('Playoffs', 'Playoff bracket', 'Save the bracket');
    await sideways('Admin Schedule');
  });
  await step(9, 'season awards and champions', async () => {
    await go(`/${slug}/awards`);
    await must('Week', 'Season awards', 'Championship', '(captain)', 'Most Valuable Player');
    await must(
      'Scoring Leader',
      'Playoffs MVP',
      'Defensive Player of the Year',
      // A name that matched nobody is kept as the old site wrote it (the page was mended).
      'Nobody Madeupmatch',
    );
    await sideways('awards');
    fs.writeFileSync(path.join(out, 'awards.txt'), await mainText());
    await go(`/${slug}/admin`);
    await area('League settings');
    await page
      .getByRole('link', { name: /^League Name/ })
      .first()
      .click();
    await page.waitForLoadState('load');
    await page
      .getByRole('link', { name: /^Awards/ })
      .first()
      .click();
    await page.waitForLoadState('load');
    await must('Name', 'Rename', 'Names not matched', 'Remove this name');
    await must('Give an award', 'Add an award', 'Change', 'Remove');
    await sideways('League settings, Awards');
    await shot('step-09-settings');
  });
  await step(10, 'own words and the sponsors', async () => {
    await go(`/${slug}/admin`);
    await area('League settings');
    await page
      .getByRole('link', { name: /^League Name/ })
      .first()
      .click();
    await page.waitForLoadState('load');
    await page
      .getByRole('link', { name: /^Your site/ })
      .first()
      .click();
    await page.waitForLoadState('load');
    await must(
      'Your own words on your public site. Each is optional and shown as plain text, exactly as you type it.',
      'Description',
      'Contact link',
    );
    await page
      .getByRole('textbox', { name: /^About/ })
      .first()
      .fill('A made-up line about the league.');
    await tap('Save your site');
    await sideways('Your site');
    await go(`/${slug}`);
    if (
      (await page
        .locator(`header a[href="/${slug}/about"], nav a[href="/${slug}/about"]`)
        .count()) === 0
    )
      seen.push('the public menu has no "About"');
    await go(`/${slug}`);
    await must('Sponsors', 'Made-up Bakery');
  });
  await step(11, 'the totals', async () => {
    await go(`/${slug}/teams`);
    await page.locator(`main a[href^="/${slug}/teams/"]`).first().click();
    await page.waitForLoadState('load');
    await page.locator(`main a[href^="/${slug}/players/"]`).first().click();
    await page.waitForLoadState('load');
    await must('Season totals', 'Totals', 'Per game');
    await sideways('a player');
    // The forfeit's player: the game counts as played and says so.
    await go(`/${slug}/teams`);
    const team = tables.teams.find((t) => t.id === forfeit.away_team_id).name;
    await page.locator(`main a[href^="/${slug}/teams/"]`).filter({ hasText: team }).first().click();
    await page.waitForLoadState('load');
    await page
      .locator(`main a[href^="/${slug}/players/"]`)
      .filter({ hasText: forfeitPlayer.name.split(' ')[0] })
      .first()
      .click();
    await page.waitForLoadState('load');
    // Its game's page says so: the player's first game of the season is the forfeit.
    const links = page.locator(`main a[href*="/games/"]:visible`);
    let found = false;
    for (let i = 0; i < Math.min(await links.count(), 8) && !found; i += 1) {
      const href = await links.nth(i).getAttribute('href');
      await go(href);
      found = (await mainText()).includes(
        'Ruled a forfeit by the league; the numbers count as played',
      );
      await page.goBack();
    }
    if (!found) seen.push('no game of the player says "Ruled a forfeit by the league; …"');
  });
  await step(12, "an old game's play by play", async () => {
    // The old season's first week, its first game (the one with plays).
    await go(`/${slug}/schedule?season=${season1.slug}`);
    await page.getByText('Week 1', { exact: true }).last().click();
    await page.locator(`main a[href*="/games/"]:visible`).first().click();
    await page.waitForLoadState('load');
    await must('Box score', 'Play by play');
    await sideways('a game');
    await shot('step-12-game');
  });
} catch (error) {
  results.push(`the walk stopped: ${error.message}`);
} finally {
  fs.writeFileSync(path.join(out, 'results.txt'), results.join('\n') + '\n');
  console.log(results.join('\n'));
  await browser?.close();
  server.child.kill();
}
