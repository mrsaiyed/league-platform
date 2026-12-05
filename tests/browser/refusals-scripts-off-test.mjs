// Step 2.217 (record 108, T-980): a refused page and "Page not found" drawn with scripts
// switched off, in a browser at 390 wide, against the web app on its made-up stand-in
// (APP_ENV=test). Each case shows its heading, its sentence and its way on, with the same
// status as before this step: a scheduler at People (403, inside the admin's frame), no such
// league, a league hidden from the visitor (a draft) and the same draft for a signed-in
// stranger (404, the same screen as no league, U-9). The 403's answer is kept by no cache
// (it names the account signed in). Part 2 (T-988): a missing game and a game address that
// is no id (404, inside the league's frame), a coach at the tracker (403), and `/admin` and
// `/news`, words of ours with no route (404, as no league). Part 3 (T-992): a missing team
// or player, a hidden season, an address that is no page and `/admin/<no area>`. Builds the
// app first unless given --no-build.
import {
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';

const failures = [];
const step = async (name, run) => {
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${whatWentWrong(error)}`);
  }
};

// The stand-in's games (stand-in-games.ts): 2 is under way, 99 is none.
const game = (n) => `01900000-0000-7000-8000-006a${n.toString(16).padStart(8, '0')}`;
const notFound = {
  status: 404,
  heading: 'Page not found',
  sentence: 'We could not find that page.',
  way: { name: 'Go to the SR Leagues start page', href: '/' },
};
const inLeague = {
  ...notFound,
  way: { name: 'Back to the league home', href: '/north-valley?start=league' },
};
const cases = [
  {
    who: 'local-scheduler-token',
    address: '/north-valley/admin/people',
    status: 403,
    heading: 'You do not have access',
    sentence: 'Your role in this league does not include this page.',
    way: { name: 'Back to the admin', href: '/north-valley/admin' },
    private: true,
  },
  { who: null, address: '/nobody-has-this', ...notFound },
  { who: null, address: '/quiet-pines', ...notFound },
  { who: 'local-stranger-token', address: '/quiet-pines/schedule', ...notFound },
  // Part 2 (T-988): a page's own "not found", inside the league's frame; the tracker's 403;
  // a word of ours with no route, answered as an address of no league.
  {
    who: null,
    address: `/north-valley/games/${game(99)}`,
    ...notFound,
    way: { name: 'Back to the league home', href: '/north-valley?start=league' },
  },
  {
    who: 'local-stranger-token',
    address: '/north-valley/games/not-a-game',
    ...notFound,
    way: { name: 'Back to the league home', href: '/north-valley?start=league' },
  },
  {
    who: 'local-coach-token',
    address: `/north-valley/score/${game(2)}`,
    status: 403,
    heading: 'You do not have access',
    sentence: 'This page is for the people who run North Valley League.',
    way: { name: 'Back to North Valley League', href: '/north-valley?start=league' },
    private: true,
  },
  { who: null, address: '/admin', ...notFound },
  { who: 'local-stranger-token', address: '/news', ...notFound },
  // Part 3 (T-992): the other pages' own "not found", inside the league's frame (or, for
  // someone the admin is open to, the admin's): a missing team or player, a hidden season
  // (answered as one that does not exist), an address that is no page, `/admin/<no area>`.
  { who: null, address: '/north-valley/teams/no-such-team', ...inLeague },
  { who: 'local-stranger-token', address: '/north-valley/players/not-a-player', ...inLeague },
  { who: null, address: '/north-valley/schedule?season=winter-2027', ...inLeague },
  { who: null, address: '/north-valley/schedule?season=no-such-season', ...inLeague },
  { who: 'local-stranger-token', address: '/north-valley/no-such-page', ...inLeague },
  { who: null, address: '/north-valley/admin/no-such-area', ...inLeague },
  {
    who: 'local-scheduler-token',
    address: '/north-valley/admin/no-such-area',
    ...notFound,
    way: { name: 'Back to the admin', href: '/north-valley/admin' },
  },
];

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
  try {
    server = startNext(['start', '--port', new URL(origin).port], {
      APP_ENV: 'test',
      PUBLIC_BASE_URL: origin,
    });
    await waitFor(`${origin}/`, server);
    browser = await launch();
    for (const one of cases) {
      const label = `${one.who === null ? 'a visitor' : one.who} at ${one.address}`;
      await step(label, async () => {
        const context = await browser.newContext({
          javaScriptEnabled: false,
          viewport: { width: 390, height: 844 },
        });
        try {
          if (one.who !== null) {
            await context.addCookies([{ name: 'srl_session', value: one.who, url: origin }]);
          }
          const page = await context.newPage();
          const answer = await page.goto(origin + one.address);
          if (answer === null) throw new Error('no answer');
          if (answer.status() !== one.status) {
            failures.push(`${label}: status ${answer.status()}, not ${one.status}`);
          }
          const heading = page.getByRole('heading', { level: 1, name: one.heading });
          if (!(await heading.isVisible())) failures.push(`${label}: no heading "${one.heading}"`);
          if (!(await page.getByText(one.sentence).isVisible())) {
            failures.push(`${label}: no sentence "${one.sentence}"`);
          }
          const way = page.getByRole('link', { name: one.way.name, exact: true });
          if (!(await way.isVisible())) failures.push(`${label}: no way on "${one.way.name}"`);
          else if ((await way.getAttribute('href')) !== one.way.href) {
            failures.push(`${label}: "${one.way.name}" leads to ${await way.getAttribute('href')}`);
          }
          const width = await page.evaluate(() => document.documentElement.scrollWidth);
          if (width > 390) failures.push(`${label}: the page is ${width} wide at 390`);
          const kept = answer.headers()['cache-control'] ?? '';
          if (one.private === true && !kept.includes('no-store')) {
            failures.push(`${label}: may be kept by a cache (Cache-Control: ${kept})`);
          }
        } finally {
          await context.close();
        }
      });
    }
  } catch (error) {
    failures.push(whatWentWrong(error));
  } finally {
    await browser?.close();
    server?.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`Refusals with scripts off failed:\n  ${failures.join('\n  ')}`);
  process.exitCode = 1;
} else {
  console.log(`Refusals with scripts off: ${cases.length} cases drawn with their status.`);
}
