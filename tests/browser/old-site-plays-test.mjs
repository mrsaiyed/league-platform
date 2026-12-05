// Step 2.284: a game's play-by-play from the old site, in a real browser at 390 wide, on the
// made-up database with a made-up export brought in at start (LOCAL_SOURCE_EXPORT; every
// name invented, T-201). The export's current season has two finished games; the first has
// the old site's log of three plays in the one shape its writer saves (`{version, events,
// names}`), the second none. Its owner (the league is a draft only they see), scripts on and
// off:
// - the first game's page has "Play by play" with the three plays and the line "Plays from
//   the old site" (P7, T-936); each player is named as the platform names them, never by the
//   log's names snapshot; it fits 390 wide and passes the accessibility checks;
// - the second game's page has no play-by-play and no such line.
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
const picture = (name) => `.local/2.284-${name}.png`;
const slug = 'practice-transfer';

// The made-up export, in the source's single-file shape (`{ tables: {...} }`).
const D = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S2 = D(2);
const [T3, T4] = [D(13), D(14)];
const [P3, P4] = [D(33), D(34)];
const team = (id, franchise, name, order) => ({
  id,
  franchise_id: franchise,
  captain: null,
  season_id: S2,
  name,
  conference: 'North',
  sort_order: order,
});
const game = (id, week, home, away, day, scores) => ({
  id,
  season_id: S2,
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
const at = (n) => ({ period: 1, clock: 1200 - n * 30, elapsed: n * 30, at: n * 1000 });
// The old site's tracker events: its own types, source team ids and registration ids. The
// names snapshot holds made-up words the page must never show.
const log = {
  version: 1,
  events: [
    { type: 'score', teamId: T3, playerId: P3, points: 2, ...at(1) },
    { type: 'score', teamId: T4, playerId: P4, points: 3, ...at(2) },
    { type: 'foul', teamId: T3, playerId: P3, ...at(3) },
  ],
  names: { [P3]: 'Snapword Cyname', [P4]: 'Snapword Diname' },
};
const madeUpExport = {
  tables: {
    seasons: [{ id: S2, slug: 'fall2026', label: 'Fall 2026', is_current: true, created_at: 'x' }],
    people: [P3, P4].map((id) => ({ id: `person-${id}` })),
    franchises: [{ id: D(21) }, { id: D(22) }],
    teams: [team(T3, D(21), 'Lakeside Owls', 1), team(T4, D(22), 'Hilltop Foxes', 2)],
    players: [
      { id: P3, season_id: S2, name: 'Cy Invented', jersey_number: 9, person_id: `person-${P3}` },
      { id: P4, season_id: S2, name: 'Di Madeup', jersey_number: 2, person_id: `person-${P4}` },
    ],
    rosters: [
      { player_id: P3, team_id: T3, sort_order: 1 },
      { player_id: P4, team_id: T4, sort_order: 1 },
    ],
    games: [
      game(D(42), 1, T3, T4, '2026-10-03', [55, 52]),
      game(D(43), 2, T4, T3, '2026-10-10', [44, 47]),
    ],
    stat_definitions: [
      { id: D(51), name: 'Points', slug: 'points', unit: null, sort_order: 1, scope: 'player' },
    ],
    game_stat_values: [
      { game_id: D(42), player_id: P3, stat_definition_id: D(51), value: 30, team_id: T3 },
    ],
    game_logs: [{ game_id: D(42), log }],
  },
};
fs.mkdirSync('.local', { recursive: true });
const exportFile = path.resolve('.local/2.284-made-up-export.json');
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

const schedule = `${origin}/${slug}/schedule`;
const wideness = (page) => page.evaluate(() => document.documentElement.scrollWidth);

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
    await step(`the two games' pages, ${label}`, async () => {
      const { context, page } = await owner(scripts);
      try {
        await page.goto(schedule);
        const games = [
          ...new Set(
            await page
              .locator(`a[href*="/${slug}/games/"]`)
              .evaluateAll((all) => all.map((a) => new URL(a.href).pathname)),
          ),
        ];
        note(`${label}: the schedule links the two games`, games.length === 2, games.join(' '));
        const seen = [];
        for (const address of games) {
          const answer = await page.goto(`${origin}${address}`);
          note(`${label}: ${address} answers 200`, answer?.status() === 200);
          const plays = page.locator('section[aria-labelledby="game-plays"]');
          const source = page.locator('[data-plays-source="old-site"]');
          seen.push({
            address,
            title: (await page.locator('#game-plays').count())
              ? ((await page.locator('#game-plays').textContent()) ?? '').trim()
              : null,
            rows: await plays.locator('table.ui-plays tbody tr').count(),
            source: (await source.count()) ? await source.innerText() : null,
            text: (await plays.count()) ? await plays.innerText() : '',
          });
          const wide = await wideness(page);
          note(`${label}: ${address} fits 390 wide`, wide <= phone.width, String(wide));
          const problems = await accessibilityProblems(page);
          note(
            `${label}: ${address} passes the accessibility checks`,
            problems.length === 0,
            problems.join('; '),
          );
          if (scripts && (await source.count())) {
            await page.screenshot({ path: picture('game-with-plays'), fullPage: true });
          }
        }
        const withPlays = seen.filter((s) => s.source !== null);
        note(
          `${label}: one game's page says "Plays from the old site"`,
          withPlays.length === 1 && withPlays[0].source === 'Plays from the old site',
          JSON.stringify(seen.map((s) => s.source)),
        );
        const it = withPlays[0];
        note(
          `${label}: its section is "Play by play" with the log's three plays`,
          it?.title === 'Play by play' && it?.rows === 3,
          JSON.stringify(it && { title: it.title, rows: it.rows }),
        );
        note(
          `${label}: its plays name the players as the platform does, never the log's snapshot`,
          it !== undefined && /Cy/.test(it.text) && /Di/.test(it.text) && !/Snapword/.test(it.text),
          it?.text.slice(0, 300),
        );
        const other = seen.find((s) => s.source === null);
        note(
          `${label}: the other game's page has no play-by-play`,
          other !== undefined && other.title === null && other.rows === 0,
          JSON.stringify(other),
        );
        const whole = await page.content();
        note(`${label}: no page sends the log's snapshot names`, !/Snapword/.test(whole));
      } finally {
        await context.close();
      }
    });
  }
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Old site plays browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Old site plays browser check passed: ${checked.length} checks in a real browser.`);
