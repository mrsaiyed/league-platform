// Step 2.320: walk docs/operations/walk-an-association.md in a real browser at 390 wide, on
// the practice association (made-up data only). Run from the repository after
// `npm run build:web`:  node docs/build/handover/association-side/walk.mjs [folder]
// Each numbered step of the walk page is one function below; it prints "as written" or
// "differs: what was seen" and keeps a picture in the folder (default .local/walk-2.320/,
// git-ignored; step 2.337 used .local/walk-2.337/).
import fs from 'node:fs';
import path from 'node:path';
import {
  freePort,
  launch,
  startNext,
  openStaffMenu,
} from '../../../../tests/browser/web-browser-kit.mjs';

const out = path.resolve(process.argv[2] ?? '.local/walk-2.320');
fs.mkdirSync(out, { recursive: true });
const origin = `http://127.0.0.1:${await freePort()}`;
const server = startNext(['start', '--port', new URL(origin).port, '--hostname', '127.0.0.1'], {
  APP_ENV: 'test',
  LOCAL_DATA: 'made-up-database',
  LOCAL_SIMULATED_ASSOCIATION: 'on',
  START_A_LEAGUE: 'on',
  PUBLIC_BASE_URL: origin,
});
const results = [];
let browser;
let page;
let nameScreen = false;
const mainText = async () =>
  (
    await page
      .locator('main')
      .innerText()
      .catch(() => '')
  ).replace(/\s+/g, ' ');
const text = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
let seen = [];
let debug = '';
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
    if (!found) seen.push(`"${w}" is not on the screen`);
  }
};
const sideways = async (label) => {
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  if (wide) {
    // Which element makes it wide: hide each one in turn and see if the page stops scrolling.
    const who = await page.evaluate(() => {
      const wide = () =>
        document.documentElement.scrollWidth > document.documentElement.clientWidth;
      const found = [];
      for (const e of document.querySelectorAll('main *, header *, footer *')) {
        const was = e.style.display;
        e.style.display = 'none';
        if (!wide()) found.push(`${e.tagName}.${String(e.className).slice(0, 40)}`);
        e.style.display = was;
      }
      return found.slice(0, 6).join(', ');
    });
    seen.push(`${label} scrolls sideways at 390 (${who})`);
  }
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
  await target.click({ timeout: 15_000 });
  await page.waitForLoadState('load');
};
const step = async (n, label, run) => {
  seen = [];
  try {
    await run();
    results.push(`${n}. ${label}: ${seen.length ? `differs: ${seen.join('; ')}` : 'as written'}`);
  } catch (error) {
    results.push(`${n}. ${label}: differs: ${String(error.message).slice(0, 1800)}`);
  }
  await shot(`step-${String(n).padStart(2, '0')}`).catch(() => {});
};
const ownerSlug = 'association-basketball';
const girlsSeason = 'Girls 2025–26';
try {
  const until = Date.now() + 8 * 60_000;
  for (;;) {
    if (server.child.exitCode !== null) throw new Error(`the server stopped:\n${server.output()}`);
    if (Date.now() > until) throw new Error('the association was not played in 8 minutes');
    try {
      const r = await fetch(`${origin}/${ownerSlug}`, { signal: AbortSignal.timeout(10_000) });
      await r.text();
      if (r.status === 200) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  browser = await launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await context.newPage();
  page.setDefaultTimeout(30_000);

  await step(1, 'sign in as the association owner', async () => {
    await go('/signin/made-up-people');
    await must('Be a made-up person');
    const person = page.locator('li[data-made-up-person]').filter({ hasText: 'Association Owner' });
    await person.getByRole('button').first().click();
    await page.waitForURL((u) => u.pathname !== '/signin/made-up-people');
    if (new URL(page.url()).pathname === '/signup/password') {
      await page.getByLabel('Password').fill('a made-up chosen password');
      await page.getByRole('button', { name: 'Save and sign in' }).click();
      await page.waitForURL((u) => u.pathname !== '/signup/password');
    }
    // The walk page does not mention it: a screen asks for the owner's name once.
    const form = page.locator('form[data-own-name="give"]');
    await page.waitForLoadState('load');
    if (
      await form.waitFor({ timeout: 10_000 }).then(
        () => true,
        () => false,
      )
    ) {
      nameScreen = true;
      await form.locator('input[name=firstName]').fill('Association');
      await form.locator('input[name=lastName]').fill('Owner');
      await form.locator('button[type=submit]').click();
      await page.locator('[data-name-screen]').waitFor({ state: 'detached' });
    }
    await must('Your account');
  });

  const sixNames = ['Basketball', 'Soccer', 'Volleyball', 'Baseball', 'Softball', 'Football'].map(
    (s) => `Made-up Schools ${s}`,
  );
  await step(2, 'your six leagues', async () => {
    await go('/account');
    await must('Your leagues', 'Leagues you own', ...sixNames, 'Admin');
    await sideways('account');
    const row = page
      .locator('ul.my-leagues > li')
      .filter({ hasText: 'Made-up Schools Basketball' });
    await row.getByRole('link', { name: 'Admin' }).click();
    await page.waitForURL(/\/association-basketball\/admin/);
  });

  await step(3, 'move between leagues', async () => {
    // On a phone the menu holds only "All your leagues" (the "Your leagues" fold is at the side of a laptop).
    await openStaffMenu(page);
    await must('All your leagues');
    const viaAccount = async (league, area) => {
      await openStaffMenu(page);
      await page.getByRole('link', { name: 'All your leagues' }).first().click();
      await page.waitForURL(/\/account/);
      const row = page.locator('ul.my-leagues > li').filter({ hasText: league });
      await row.getByRole('link', { name: 'Admin' }).click();
      await page.waitForURL(/\/admin/);
      if (area) {
        await openStaffMenu(page);
        await page.getByRole('link', { name: area, exact: true }).first().click();
        await page.waitForURL(/\/admin\//);
      }
    };
    await viaAccount('Made-up Schools Soccer', 'Teams');
    await must('Teams');
    await viaAccount('Made-up Schools Volleyball', 'Teams');
    await shot('step-03-teams');
  });

  const area = async (name) => {
    await openStaffMenu(page);
    await page.getByRole('link', { name, exact: true }).first().click();
    await page.waitForLoadState('load');
  };
  const choose = (word) =>
    page.locator('label').filter({ hasText: word }).locator('input[type=radio]').first().check();
  const startLeague = async (name, kind, sport) => {
    await go('/account');
    await must('Start a league');
    await page.getByLabel('League name').fill(name);
    await must('Short name (its address)', 'Time zone');
    await page.getByLabel('Time zone').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Start the league' }).click();
    await page
      .waitForURL((u) => !u.pathname.startsWith('/account'), { timeout: 20_000 })
      .catch(async () => {
        throw new Error(`still on ${page.url()}: ${(await text()).slice(0, 900)}`);
      });
    await must('What kind of league is it?');
    await choose(kind);
    if (sport) {
      await page.getByLabel('Sport', { exact: true }).selectOption({ label: sport });
      await must(
        'Only basketball has live scoring. Other sports keep final scores, with draws and points as the sport usually has them. You can change any of it later.',
      );
    }
  };
  await step(4, 'start a league as soccer', async () => {
    await startLeague('Lakeside Soccer', 'Youth league', 'Soccer');
    await shot('step-04-kind');
    await tap('Next');
    await page.getByRole('heading', { name: 'Name and place' }).waitFor({ timeout: 20_000 });
  });
  await step(5, 'set it up', async () => {
    const next = async (button, heading) => {
      await tap(button);
      await page
        .getByRole('heading', { name: heading })
        .waitFor({ timeout: 20_000 })
        .catch(async () => {
          throw new Error(
            `after "${button}" still ${page.url()} : ${(await mainText()).slice(0, 500)}`,
          );
        });
    };
    await must('Name and place');
    await next('Next', 'Who plays?');
    await choose('Under-18s');
    await shot('step-05-who');
    await tap('Next');
    await page.waitForFunction(() => !document.body.innerText.includes('Who plays?'), null, {
      timeout: 20_000,
    });
    await shot('step-05-groups');
    await tap('Next');
    await page.getByRole('heading', { name: 'Starting settings' }).waitFor({ timeout: 20_000 });
    await shot('step-05-starting');
    await tap('Looks right');
    await page.waitForLoadState('load');
    await go('/account');
    await must('Lakeside Soccer');
  });
  await step(6, 'enter a draw, see the standings', async () => {
    await go('/association-soccer/admin');
    await area('Schedule');
    await must('Add a game');
    await page.getByText('Add a game', { exact: true }).first().click();
    const form = page
      .locator('form')
      .filter({ has: page.getByRole('button', { name: 'Add game', exact: true }) })
      .first();
    await form.scrollIntoViewIfNeeded();
    const selects = form.locator('select');
    await selects.nth(0).selectOption({ index: 1 });
    await selects.nth(1).selectOption({ index: 2 });
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await form.getByLabel('Date').fill(yesterday);
    await form.getByLabel('Time').fill('10:00');
    await shot('step-06-add-game');
    await form.getByRole('button', { name: 'Add game', exact: true }).click();
    await page.waitForLoadState('load');
    await page.waitForTimeout(2000);
    debug = (await mainText()).slice(0, 700);
    if ((await page.getByRole('button', { name: 'Publish this schedule' }).count()) > 0)
      await tap('Publish this schedule');
    await go('/association-soccer/admin/games');
    await must('AWAITING RESULT');
    await page
      .getByText('Enter the final score', { exact: true })
      .first()
      .click({ timeout: 15_000 })
      .catch(async () => {
        throw new Error(`no "Enter the final score": ${(await mainText()).slice(0, 700)}`);
      });
    const scores = page.locator('input[type=number]');
    await scores.nth(0).fill('1');
    await scores.nth(1).fill('1');
    await tap('Save final score');
    await must('Make this final?', 'Yes, make it final');
    await shot('step-06-confirm');
    await tap('Yes, make it final');
    await page.waitForTimeout(2500);
    await shot('step-06-saved');
    await must('Saved:', 'is final.');
    const t = await text();
    if (/\bLive\b/.test(t) || t.includes('Box score'))
      seen.push('Games offers Live or Box score for soccer');
    await go('/association-soccer/standings');
    await must('The standings.');
    await sideways('soccer standings');
    await shot('step-06-standings');
    if ((await text()).includes('Stats')) seen.push('the public menu has "Stats" for soccer');
  });
  await step(7, 'basketball Girls teams', async () => {
    await go('/association-basketball/admin');
    await openStaffMenu(page);
    await page.getByRole('link', { name: 'Teams', exact: true }).first().click();
    await page.waitForLoadState('load');
    await page.locator('select').first().selectOption({ label: girlsSeason });
    await page.waitForLoadState('load');
    await page.waitForTimeout(1500);
    await must('Teams of', girlsSeason, 'Program:', 'Girls');
    await sideways('basketball teams');
  });
  await step(8, 'bring people in from a file', async () => {
    await go('/association-basketball/admin');
    await area('Schedule');
    await tap('Import games from a spreadsheet');
    await must('Import people and teams', 'Download the people and teams template (CSV)');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }),
      page.getByText('Download the people and teams template (CSV)').first().click(),
    ]);
    const template = fs.readFileSync(await download.path(), 'utf8');
    const header = template.split(/\r?\n/)[0];
    fs.writeFileSync(path.join(out, 'people-template.csv'), template);
    const columns = header.split(',').map((c) => c.trim().toLowerCase());
    const value = (c, i) =>
      /first/.test(c)
        ? ['Mina', 'Omar', 'Lena'][i]
        : /last/.test(c)
          ? ['Walker', 'Brooks', 'Hale'][i]
          : /birth/.test(c)
            ? ['1990-04-12', '1988-09-30', '1991-01-05'][i]
            : /team/.test(c)
              ? 'Walk Test Team'
              : /number|jersey/.test(c)
                ? String(10 + i)
                : /role/.test(c)
                  ? i === 2
                    ? 'Coach'
                    : 'Player'
                  : '';
    const rows = [0, 1, 2].map((i) => columns.map((c) => value(c, i)).join(','));
    const file = path.join(out, 'people.csv');
    fs.writeFileSync(file, `${header}\n${rows.join('\n')}\n`);
    await page.getByLabel('People and teams file (CSV)').setInputFiles(file);
    await page.getByRole('button', { name: 'Upload people and teams' }).click();
    await must('Teams to create');
    await sideways('the people import preview');
    await shot('step-08-preview');
    const t = await mainText();
    if (!/\bpeople\b/i.test(t)) seen.push('the preview does not say how many people it names');
    await tap('Add the people and teams');
    await must('The people and teams were added.', 'Undo this import');
    await shot('step-08-added');
  });
  // Step 2.321's part of step 8: schools into districts from one file, in Lakeside Soccer.
  await step('8b', 'schools into districts from one file', async () => {
    await go('/lakeside-soccer/admin');
    await area('Schedule');
    await tap('Import games from a spreadsheet');
    await must('Import people and teams');
    const file = path.join(out, 'districts.csv');
    fs.writeFileSync(
      file,
      'Team,District\nNorthgate School,Walk North\nEastfield School,Walk North\nSouthmoor School,Walk South\n',
    );
    await page.getByLabel('People and teams file (CSV)').setInputFiles(file);
    await page.getByRole('button', { name: 'Upload people and teams' }).click();
    // "Divisions to create" is in the league's own word: a youth league says "Age groups".
    await must('to create: Walk North', 'Walk South');
    await sideways('the districts import preview');
    await shot('step-08b-preview');
    await tap('Add the people and teams');
    await must('The people and teams were added.', 'Undo this import');
    await area('Teams');
    await must('Northgate School', 'Walk North', 'Walk South');
    await sideways('Lakeside Soccer teams');
    await shot('step-08b-teams');
  });
  await step(9, 'association look and pages for a new league', async () => {
    await startLeague('Lakeside Schools', 'School league');
    await must('Association', 'Starts in the Association design.');
    await shot('step-09-kind');
    await tap('Next');
    await page.getByRole('heading', { name: 'Name and place' }).waitFor({ timeout: 20_000 });
    for (let i = 0; i < 6 && /\/setup/.test(page.url()); i += 1) {
      await tap('Skip this question');
      await page.waitForTimeout(1500);
    }
    await go('/lakeside-schools/admin/site');
    await shot('step-09-edit-site');
    await must('Home', 'Publish', 'Design');
    const pages = await mainText();
    fs.writeFileSync(path.join(out, 'step-09-edit-site.txt'), pages);
    for (const word of ['Standings', 'Schools', 'Latest results', 'Playoff bracket', 'Sponsors'])
      if (!pages.includes(word))
        seen.push(`the draft's pages do not list "${word}" (saw: ${pages.slice(0, 300)})`);
    await sideways('Edit site');
  });
  const publicPages = [
    ['Home', ''],
    ['Standings', '/standings'],
    ['Schedule', '/schedule'],
    ['Teams', '/teams'],
  ];
  await step(10, 'the practice leagues public site', async () => {
    for (const slug of ['basketball', 'soccer', 'volleyball', 'baseball', 'softball', 'football']) {
      await go(`/association-${slug}`);
      await sideways(`association-${slug} home`);
    }
    await go('/association-basketball');
    await must(
      'See the schedule',
      'View the standings',
      'On the schedule',
      'The standings',
      'Schools',
      'See the teams',
      'Recent results',
    );
    await shot('step-10-home');
    for (const [label, suffix] of publicPages.slice(1)) {
      const r = await page.goto(`${origin}/association-basketball${suffix}`);
      if (!r || r.status() >= 400) seen.push(`${label} (${suffix}) answered ${r?.status()}`);
      await sideways(label);
      await shot(`step-10-${label.toLowerCase()}`);
    }
  });
} catch (error) {
  results.push(`the walk stopped: ${error.message}`);
} finally {
  fs.writeFileSync(path.join(out, 'results.txt'), results.join('\n') + '\n');
  console.log(results.join('\n'));
  await browser?.close();
  server.child.kill();
}
