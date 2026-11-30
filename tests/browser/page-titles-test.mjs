// Step 2.134: page titles, link previews and the site's icon, in a real browser on the web
// app's made-up stand-in (APP_ENV=test). Nothing leaves this computer; every league is made up.
//
// - Each public page of both seed leagues has its tab title in the form "Schedule · North
//   Valley League" (the league's name alone on its home), and a preview (Open Graph and the
//   summary card) with the same title, the league's name as the site and a sentence that
//   names the league. A link-preview reader (a robot, which gets the page's head whole) finds
//   the same marks in the head of the HTML as it arrived.
// - A game's page: both teams in the title, and a preview with both teams, the score once
//   there is one, and the league's name.
// - No preview names a person (so a youth league's name setting is kept): a player's page
//   is "Player · …", its name in neither the title nor the preview.
// - An admin page reads "Teams · Admin · North Valley League" for its admin.
// - A draft league gives nothing away to a visitor: no name in its title, no preview of its
//   own; the icon is ours there too.
// - Every page names an icon, and the icon's address answers (not "not found").
// `--no-build` serves the build already here.
import {
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';
import { liveGame } from './tracker-driver.mjs';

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

const leagues = [
  { slug: 'north-valley', name: 'North Valley League', players: true },
  // The youth one: its seed has no players, so none of its pages names one.
  { slug: 'harbor-city', name: 'Harbor City League', players: false },
];
const draft = { slug: 'quiet-pines', name: 'Quiet Pines' };
const limit = { timeout: 60_000 };
const robot = 'facebookexternalhit/1.1';
const owner = 'srl_session=local-owner-token';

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
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

/** The page's title and preview marks, as the browser has them once the page is drawn. */
async function marksOf(page) {
  await page.waitForFunction(() => document.title.trim() !== '', null, { timeout: 10_000 });
  return page.evaluate(() => {
    const meta = (key) =>
      document
        .querySelector(`meta[property="${key}"], meta[name="${key}"]`)
        ?.getAttribute('content') ?? null;
    return {
      title: document.title,
      ogTitle: meta('og:title'),
      ogSite: meta('og:site_name'),
      ogDescription: meta('og:description'),
      description: meta('description'),
      card: meta('twitter:card'),
      icons: [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map(
        (link) => link.getAttribute('href'),
      ),
    };
  });
}

/** The head of a page as a link-preview robot gets it. */
async function robotHead(address, cookie) {
  const headers = { 'user-agent': robot, ...(cookie === undefined ? {} : { cookie }) };
  const html = await (await fetch(address, { headers })).text();
  return /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? '';
}

/** Checks one page: its title is `title`, and its preview carries the same with the league. */
async function checkPage(page, address, title, leagueName, label, cookie) {
  const response = await page.goto(address, limit);
  note(`${label}: opens`, response?.status() === 200, String(response?.status()));
  const marks = await marksOf(page);
  note(
    `${label}: tab title`,
    typeof title === 'string' ? marks.title === title : title.test(marks.title),
    marks.title,
  );
  note(
    `${label}: preview title is the tab's`,
    marks.ogTitle === marks.title,
    String(marks.ogTitle),
  );
  note(
    `${label}: preview names the league as the site`,
    marks.ogSite === leagueName,
    String(marks.ogSite),
  );
  note(
    `${label}: preview sentence names the league`,
    (marks.ogDescription ?? '').includes(leagueName) && marks.description === marks.ogDescription,
    String(marks.ogDescription),
  );
  note(`${label}: summary card`, marks.card === 'summary', String(marks.card));
  note(`${label}: names an icon`, marks.icons.includes('/favicon.ico'), marks.icons.join(' '));
  const head = await robotHead(address, cookie);
  note(
    `${label}: a preview robot finds the preview in the head`,
    head.includes('property="og:title"') && head.includes('property="og:description"'),
  );
  return marks;
}

if (browser) {
  await step('the icon answers', async () => {
    for (const icon of ['/favicon.ico', '/tracker-icon-192.png']) {
      const response = await fetch(`${origin}${icon}`);
      const type = response.headers.get('content-type') ?? '';
      note(
        `${icon} answers with an image`,
        response.status === 200 && type.startsWith('image/'),
        `${response.status} ${type}`,
      );
    }
  });

  for (const league of leagues) {
    await step(`${league.name}: the public pages`, async () => {
      const context = await browser.newContext();
      const page = await context.newPage();
      const base = `${origin}/${league.slug}`;
      await checkPage(page, base, league.name, league.name, `${league.slug} home`);
      for (const [path, name] of [
        ['/schedule', 'Schedule'],
        ['/standings', 'Standings'],
        ['/stats', 'Stats'],
        ['/teams', 'Teams'],
      ]) {
        await checkPage(
          page,
          `${base}${path}`,
          `${name} · ${league.name}`,
          league.name,
          `${league.slug}${path}`,
        );
      }
      // A team, a player and every game the schedule links to.
      for (const [list, shape, name] of [
        ['/teams', /\/teams\/[^/]+$/, 'Team'],
        ...(league.players ? [['/stats', /\/players\/[^/]+$/, 'Player']] : []),
      ]) {
        await page.goto(`${base}${list}`, limit);
        const hrefs = await page.$$eval('main a[href]', (as) =>
          as.map((a) => a.getAttribute('href')),
        );
        const found = hrefs.find((h) => h !== null && shape.test(new URL(h, origin).pathname));
        note(`${league.slug}: a ${name.toLowerCase()} link on ${list}`, found !== undefined);
        if (found !== undefined) {
          await checkPage(
            page,
            new URL(found, origin).href,
            `${name} · ${league.name}`,
            league.name,
            `${league.slug} ${name.toLowerCase()}`,
          );
        }
      }
      await page.goto(`${base}/schedule`, limit);
      const games = [
        ...new Set(
          (await page.$$eval('main a[href]', (as) => as.map((a) => a.getAttribute('href'))))
            .filter((h) => h !== null && /\/games\/[^/]+$/.test(new URL(h, origin).pathname))
            .map((h) => new URL(h, origin).href),
        ),
      ];
      note(`${league.slug}: the schedule links to games`, games.length > 0);
      let finals = 0;
      for (const game of games.slice(0, 8)) {
        const marks = await checkPage(
          page,
          game,
          new RegExp(`^(.+) at (.+) · ${league.name}$`),
          league.name,
          `${league.slug} game ${game.split('/').pop()}`,
        );
        const [, away, home] = new RegExp(`^(.+) at (.+) · `).exec(marks.title) ?? [];
        const sentence = marks.ogDescription ?? '';
        note(
          `${league.slug} game: the preview names both teams`,
          away !== undefined && sentence.includes(away) && sentence.includes(home),
          sentence,
        );
        if (/^Final: .+ \d+, .+ \d+\. A game of /.test(sentence)) finals += 1;
      }
      note(`${league.slug}: a final game previews with its score`, finals > 0);
      await context.close();
    });
  }

  // The seed's live game has no plays yet, so no score: its preview names both teams and
  // says no result (a live game's score is checked in game-preview.test.ts).
  await step('a game under way previews with no result', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const marks = await checkPage(
      page,
      `${origin}/north-valley/games/${liveGame}`,
      / at .+ · North Valley League$/,
      'North Valley League',
      'the live game',
    );
    note(
      'the live game: both teams, no result',
      /^(Under way: .+ \d+, .+ \d+\. A game of|.+ at .+, a game of) North Valley League\.$/.test(
        marks.ogDescription ?? '',
      ),
      String(marks.ogDescription),
    );
    await context.close();
  });

  // No preview names a person, so a youth league's name setting is never overstepped: the
  // adult league's player page, whose heading is the player's full name, proves it.
  await step('a player page names no one in its title or preview', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${origin}/north-valley/stats`, limit);
    const href = await page
      .locator('main a[href*="/players/"]')
      .first()
      .getAttribute('href', limit);
    await page.goto(new URL(href, origin).href, limit);
    const heading = (await page.locator('h1').first().innerText()).trim();
    const marks = await marksOf(page);
    const said = [marks.title, marks.ogTitle, marks.ogDescription, marks.description].join(' ');
    note(
      'player page: no name in the title or the preview',
      heading !== '' && !said.includes(heading),
      `${heading} / ${said}`,
    );
    await context.close();
  });

  await step('an admin page, for its admin', async () => {
    const context = await browser.newContext();
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    await checkPage(
      page,
      `${origin}/north-valley/admin/teams`,
      'Teams · Admin · North Valley League',
      'North Valley League',
      'admin teams',
      owner,
    );
    await checkPage(
      page,
      `${origin}/north-valley/admin`,
      'Admin · North Valley League',
      'North Valley League',
      'admin home',
      owner,
    );
    await context.close();
  });

  await step('a draft league gives nothing away', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    for (const path of ['', '/schedule', '/teams', `/games/${liveGame}`]) {
      const address = `${origin}/${draft.slug}${path}`;
      await page.goto(address, limit);
      const marks = await marksOf(page);
      const said = JSON.stringify(marks);
      note(
        `draft ${path || 'home'}: no name, no preview`,
        !said.includes(draft.name) &&
          marks.ogTitle === null &&
          marks.ogDescription === null &&
          marks.description === null,
        said,
      );
      note(
        `draft ${path || 'home'}: our icon`,
        marks.icons.includes('/favicon.ico'),
        marks.icons.join(' '),
      );
      const head = await robotHead(address);
      note(
        `draft ${path || 'home'}: a robot finds no name`,
        !head.includes(draft.name) && !head.includes('og:'),
      );
    }
    await context.close();
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Page titles browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Page titles browser test passed (${checked.length} checks).`);
