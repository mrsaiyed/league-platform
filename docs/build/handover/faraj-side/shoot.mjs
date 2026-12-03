// Step 2.300 part a: pictures of the old Faraj site beside our product, at 390 and 1280 wide,
// for the founder to look at on a phone. Both sides are drawn from ONE made-up data set (every
// team and person invented, T-201):
// - the old site from its own public code (a read-only clone, git-ignored, never committed),
//   served to this computer only, its database client answered in the browser by a stand-in
//   that reads the made-up rows; every other address it asks for is refused, except the
//   public 3D library and fonts it loads; its pictures of real people and real sponsors are
//   replaced by grey boxes;
// - our product on the made-up database, the same rows brought in by the transfer
//   (LOCAL_SOURCE_EXPORT, step 2.260), seen by its made-up owner.
// Run from the repository: node docs/build/handover/faraj-side/shoot.mjs <clone folder>
// (after a `next build` of apps/web). Pictures land beside this file.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  answerNameScreen,
  freePort,
  launch,
  startNext,
  waitFor,
} from '../../../../tests/browser/web-browser-kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(path.resolve('package.json'))('sharp');
// `--ours` takes our pictures only (step 2.316), leaving the old site's as they are.
const oursOnly = process.argv.includes('--ours');
const clone = path.resolve(oursOnly ? '.' : (process.argv[2] ?? ''));
if (!oursOnly && !fs.existsSync(path.join(clone, 'index.html'))) {
  console.error('Give the folder of the old site’s clone.');
  process.exit(1);
}

// ---- The made-up data, in the old site's table shape -------------------------------------
const D = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const seasons = [
  {
    id: D(1),
    slug: 'practice1',
    label: 'Practice Season 1',
    is_current: false,
    current_week: 6,
    total_weeks: 6,
    created_at: '2025-09-01T00:00:00+00:00',
  },
  {
    id: D(2),
    slug: 'practice2',
    label: 'Practice Season 2',
    is_current: true,
    current_week: 6,
    total_weeks: 6,
    created_at: '2026-09-01T00:00:00+00:00',
  },
];
const teamNames = [
  'Lakeside Owls',
  'Hilltop Foxes',
  'Riverside Hawks',
  'Harbor Lynx',
  'Meadow Bison',
  'Canyon Wolves',
];
const firsts =
  'Ari Bram Cato Dov Eli Fen Gil Hal Ivo Jory Kip Lem Milo Nils Oren Pim Quill Rafe Sol Tam Ulf Vik Wes Xan Yuri Zev Abe Bex Cal Dax'.split(
    ' ',
  );
const lasts = ['Madeup', 'Sample', 'Invented', 'Example', 'Testwell', 'Notreal'];
const people = firsts.map((first, i) => ({
  id: `person-${i + 1}`,
  name: `${first} ${lasts[i % lasts.length]}`,
}));
const franchises = teamNames.map((_, t) => ({ id: D(90 + t) }));
const teams = [];
const players = [];
const rosters = [];
const games = [];
const gameStats = [];
const awards = [];
let next = 100;
const points = {
  id: D(51),
  name: 'Points',
  slug: 'points',
  unit: null,
  sort_order: 1,
  scope: 'game',
};
// Each team: five players; the first is the captain. Seasons share the same people.
for (const season of seasons) {
  const s = season.id === D(1) ? 0 : 1;
  teamNames.forEach((name, t) => {
    const team = {
      id: D(next++),
      season_id: season.id,
      franchise_id: franchises[t].id,
      name,
      conference: t < 3 ? 'North' : 'South',
      captain: people[t * 5].name,
      sort_order: t + 1,
    };
    teams.push(team);
    for (let k = 0; k < 5; k += 1) {
      const person = people[t * 5 + k];
      const player = {
        id: D(next++),
        season_id: season.id,
        name: person.name,
        jersey_number: (t * 7 + k * 3 + s) % 40,
        person_id: person.id,
      };
      players.push(player);
      rosters.push({ player_id: player.id, team_id: team.id, sort_order: k + 1 });
    }
  });
}
const seasonTeams = (sid) => teams.filter((t) => t.season_id === sid);
const teamPlayers = (tid) =>
  rosters.filter((r) => r.team_id === tid).map((r) => players.find((p) => p.id === r.player_id));
// A made-up but steady score: no randomness, so pictures are the same on every run.
const score = (a, b, week, s) => 38 + ((a * 13 + b * 7 + week * 5 + s * 3) % 25);
function addGame(season, week, index, home, away, day) {
  const s = season.id === D(1) ? 0 : 1;
  const hs = score(teamNames.indexOf(home.name), teamNames.indexOf(away.name), week, s);
  let as = score(teamNames.indexOf(away.name), teamNames.indexOf(home.name), week + 1, s);
  if (as === hs) as += 2;
  const game = {
    id: D(next++),
    season_id: season.id,
    week,
    game_index: index,
    home_team_id: home.id,
    away_team_id: away.id,
    scheduled_at: `${day}T${17 + index}:00:00+00:00`,
    forfeit_team_id: null,
    status: 'final',
    clock_running: false,
    home_score: hs,
    away_score: as,
  };
  games.push(game);
  for (const [team, total] of [
    [home, hs],
    [away, as],
  ]) {
    const five = teamPlayers(team.id);
    const shares = [0.3, 0.25, 0.2, 0.15];
    let left = total;
    five.forEach((p, k) => {
      const value = k < 4 ? Math.round(total * shares[k]) : left;
      left -= k < 4 ? value : 0;
      gameStats.push({
        game_id: game.id,
        player_id: p.id,
        stat_definition_id: points.id,
        value,
        team_id: team.id,
      });
    });
  }
  return game;
}
const winner = (g, home, away) => (g.home_score > g.away_score ? home : away);
// Five regular weeks (each team meets the other five once), then the playoff week: two
// semifinals (games 1 and 2) and the final (game 3), as the old site draws its bracket.
const pairings = [
  [
    [0, 5],
    [1, 4],
    [2, 3],
  ],
  [
    [0, 4],
    [5, 3],
    [1, 2],
  ],
  [
    [0, 3],
    [4, 2],
    [5, 1],
  ],
  [
    [0, 2],
    [3, 1],
    [4, 5],
  ],
  [
    [0, 1],
    [2, 5],
    [3, 4],
  ],
];
const seasonWeeks = {};
for (const season of seasons) {
  const list = seasonTeams(season.id);
  const year = season.id === D(1) ? 2025 : 2026;
  const day = (week) => new Date(Date.UTC(year, 9, 3 + (week - 1) * 7)).toISOString().slice(0, 10);
  pairings.forEach((week, w) =>
    week.forEach(([a, b], g) => addGame(season, w + 1, g + 1, list[a], list[b], day(w + 1))),
  );
  // The playoff seeds, from the regular season only.
  const wins = new Map(list.map((t) => [t.id, 0]));
  for (const g of games.filter((x) => x.season_id === season.id)) {
    const w = g.home_score > g.away_score ? g.home_team_id : g.away_team_id;
    wins.set(w, wins.get(w) + 1);
  }
  const seeds = [...list].sort((a, b) => wins.get(b.id) - wins.get(a.id));
  const semi1 = addGame(season, 6, 1, seeds[0], seeds[3], day(6));
  const semi2 = addGame(season, 6, 2, seeds[1], seeds[2], day(6));
  const f1 = winner(semi1, seeds[0], seeds[3]);
  const f2 = winner(semi2, seeds[1], seeds[2]);
  const final = addGame(season, 6, 3, f1, f2, day(6));
  const champion = winner(final, f1, f2);
  seasonWeeks[season.id] = { champion };
  // Weekly awards: three players of the match and a good-character award per week; the
  // champion, the MVP and the scoring leader on the last week's row, as the old site keeps
  // them.
  for (let week = 1; week <= 6; week += 1) {
    const pick = (k) => people[(week * 7 + k * 11 + (season.id === D(1) ? 3 : 0)) % 30].name;
    awards.push({
      id: D(next++),
      season_id: season.id,
      week,
      akhlaq: pick(0),
      motm1: pick(1),
      motm2: pick(2),
      motm3: pick(3),
      ...(week === 6
        ? {
            champ: champion.name,
            mvp: teamPlayers(champion.id)[1].name,
            scoring: teamPlayers(seeds[0].id)[0].name,
          }
        : {}),
    });
  }
}
const current = seasons[1];
const contentBlocks = [
  { key: 'hero_badge', value: 'Practice Season 2 · Made-up data', season_id: current.id },
  {
    key: 'conferences_layout',
    value: JSON.stringify({
      conferences: [
        { id: 'North', name: 'North', sort_order: 0 },
        { id: 'South', name: 'South', sort_order: 1 },
      ],
    }),
    season_id: null,
  },
  ...seasons.flatMap((season) => [
    { key: 'playoffs_by_week', value: JSON.stringify({ 6: true }), season_id: season.id },
    {
      key: 'playoffs_mvp',
      value: teamPlayers(seasonWeeks[season.id].champion.id)[0].name,
      season_id: season.id,
    },
    { key: 'dpoy', value: people[season.id === D(1) ? 12 : 17].name, season_id: season.id },
  ]),
];
const sponsors = [
  {
    id: D(81),
    season_id: current.id,
    type: 'title',
    name: 'Made-up Bakery',
    label: 'Title sponsor',
  },
];
const tables = {
  seasons,
  teams,
  players,
  rosters,
  games,
  game_stat_values: gameStats,
  awards,
  stat_definitions: [points],
  player_stat_values: [],
  sponsors,
  media_items: [],
  media_slots: [],
  content_blocks: contentBlocks,
  game_logs: [],
};

// ---- The stand-in for the old site's database client, run in its page -------------------
const standIn = `
const rowsOf = (t) => (window.__MADE_UP__[t] || []).map((r) => ({ ...r }));
function query(table) {
  const tests = []; const orders = []; let one = false;
  const q = {
    select() { return q; }, limit() { return q; }, range() { return q; },
    eq(c, v) { tests.push((r) => String(r[c]) === String(v)); return q; },
    in(c, vs) { const s = vs.map(String); tests.push((r) => s.includes(String(r[c]))); return q; },
    is(c, v) { tests.push((r) => (r[c] ?? null) === v); return q; },
    or(text) {
      const parts = text.split(',').map((p) => p.split('.'));
      tests.push((r) => parts.some(([c, op, v]) => op === 'is' ? (r[c] ?? null) === null : String(r[c]) === v));
      return q;
    },
    order(c, o) { orders.push([c, o?.ascending === false ? -1 : 1]); return q; },
    single() { one = true; return q; }, maybeSingle() { one = true; return q; },
    then(resolve, reject) {
      let rows = rowsOf(table).filter((r) => tests.every((t) => t(r)));
      rows.sort((a, b) => { for (const [c, d] of orders) { if (a[c] < b[c]) return -d; if (a[c] > b[c]) return d; } return 0; });
      return Promise.resolve({ data: one ? rows[0] ?? null : rows, error: null }).then(resolve, reject);
    },
  };
  return q;
}
const channel = { on() { return channel; }, subscribe() { return channel; }, unsubscribe() {} };
export function createClient() {
  return { from: query, rpc: async () => ({ data: null, error: null }), channel: () => channel, removeChannel() {} };
}
`;
const grey = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

// ---- Serving the clone to this computer only ---------------------------------------------
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
};
const oldServer = http.createServer((request, response) => {
  const name = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  const file = path.resolve(clone, '.' + (name === '/' ? '/index.html' : name));
  if (
    !file.startsWith(clone + path.sep) ||
    !fs.existsSync(file) ||
    fs.statSync(file).isDirectory()
  ) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.writeHead(200, {
    'content-type': types[path.extname(file)] ?? 'application/octet-stream',
  });
  response.end(fs.readFileSync(file));
});
await new Promise((resolve) => oldServer.listen(0, '127.0.0.1', resolve));
const oldOrigin = `http://127.0.0.1:${oldServer.address().port}`;

// Pictures of real people and real sponsors' logos: grey boxes.
const hidden = /\/images\/(champions|teams)\/|\/images\/[a-z]+-logo\.png/;
async function guard(page) {
  await page.addInitScript((rows) => {
    window.__MADE_UP__ = rows;
  }, tables);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === oldOrigin) {
      if (hidden.test(url.pathname)) return route.fulfill({ body: grey, contentType: 'image/png' });
      return route.continue();
    }
    if (url.hostname === 'esm.sh' && url.pathname.includes('supabase')) {
      return route.fulfill({ body: standIn, contentType: 'text/javascript' });
    }
    if (['esm.sh', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) {
      return route.continue();
    }
    return route.abort();
  });
}

// ---- Our product, on the made-up database, with the same rows brought in ----------------
fs.mkdirSync('.local', { recursive: true });
const exportFile = path.resolve('.local/2.300-made-up-export.json');
fs.writeFileSync(exportFile, JSON.stringify({ tables: { ...tables, people, franchises } }));
const origin = `http://localhost:${await freePort()}`;
const server = startNext(['start', '--port', new URL(origin).port], {
  APP_ENV: 'test',
  LOCAL_DATA: 'made-up-database',
  LOCAL_SOURCE_EXPORT: exportFile,
  PUBLIC_BASE_URL: origin,
});
const slug = 'practice-transfer';
let browser;
const sizes = [
  ['390', { width: 390, height: 844 }, 4400],
  ['1280', { width: 1280, height: 800 }, 2400],
];
const shots = [];
try {
  await waitFor(`${origin}/`, server);
  browser = await launch();
  // The made-up owner signs in once (the brought-in league is a draft only they see).
  const signIn = await browser.newContext({ viewport: sizes[0][1] });
  const p = await signIn.newPage();
  p.setDefaultTimeout(30_000);
  await p.goto(`${origin}/signin/made-up-people`);
  await Promise.all([
    p.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
    p.getByRole('button', { name: 'Open Practice Transfer as Practice Owner' }).click(),
  ]);
  if (new URL(p.url()).pathname === '/signup/password') {
    await p.getByLabel('Password').fill('a made-up chosen password');
    await Promise.all([
      p.waitForURL((url) => url.pathname !== '/signup/password'),
      p.getByRole('button', { name: 'Save and sign in' }).click(),
    ]);
    await answerNameScreen(p, 'Made-up', 'Owner');
  }
  const owner = await signIn.storageState();
  await signIn.close();

  const take = async (page, name, cap, width, from = 0) => {
    const height = (await page.evaluate(() => document.documentElement.scrollHeight)) - from;
    const file = path.join(here, `${name}.png`);
    await page.screenshot({
      path: file,
      fullPage: true,
      clip: { x: 0, y: from, width, height: Math.min(height, cap) },
    });
    // Small enough for a phone: a palette of colours, under 300 KB each.
    const small = await sharp(file)
      .png({ palette: true, quality: 70, compressionLevel: 9 })
      .toBuffer();
    fs.writeFileSync(file, small);
    shots.push(file);
  };
  // Ours, the same pages; Home whole (its season awards and trophy come last, step 2.316).
  const takeOurs = async (label, viewport, cap) => {
    const ourContext = await browser.newContext({ viewport, storageState: owner });
    const ours = await ourContext.newPage();
    ours.setDefaultTimeout(30_000);
    const pages = oursOnly ? ['home', 'awards'] : ['home', 'standings', 'awards', 'team'];
    for (const page of pages) {
      if (page === 'team') {
        await ours.goto(`${origin}/${slug}/teams`);
        const href = await ours
          .locator(`main a[href^="/${slug}/teams/"]`)
          .first()
          .getAttribute('href');
        await ours.goto(`${origin}${href}`);
      } else {
        await ours.goto(`${origin}/${slug}${page === 'home' ? '' : `/${page}`}`);
      }
      await take(ours, `ours-${page}-${label}`, page === 'home' ? cap * 2 : cap, viewport.width);
    }
    await ourContext.close();
  };
  for (const [label, viewport, cap] of sizes) {
    // The old site: each page by its own menu address; a team's page is its roster, opened.
    if (oursOnly) await takeOurs(label, viewport, cap);
    if (oursOnly) continue;
    const oldContext = await browser.newContext({ viewport });
    const old = await oldContext.newPage();
    old.setDefaultTimeout(30_000);
    await guard(old);
    for (const page of ['home', 'standings', 'awards', 'team']) {
      await old.goto(`${oldOrigin}/#${page === 'team' ? 'teams' : page}`);
      await old.waitForFunction(() => !document.querySelector('.page.active .loading'));
      if (page === 'team') {
        await old.locator('.team-card').first().click();
        await old.locator('#roster-content').waitFor();
      }
      await old.waitForTimeout(2500); // the 3D trophy and the fonts settle
      if (page === 'awards') {
        // Its 3D trophy fills the first screens as one scrolls; the awards come after it.
        await take(old, `old-trophy-${label}`, viewport.height, viewport.width);
        const top = await old
          .locator('#awards-week-select')
          .evaluate((e) => e.getBoundingClientRect().top + window.scrollY);
        await take(old, `old-awards-${label}`, cap, viewport.width, Math.max(0, top - 160));
      } else {
        await take(old, `old-${page}-${label}`, cap, viewport.width);
      }
    }
    await oldContext.close();
    await takeOurs(label, viewport, cap);
  }
} finally {
  await browser?.close();
  server.child.kill();
  oldServer.close();
}
for (const file of shots) console.log(path.basename(file), fs.statSync(file).size);
