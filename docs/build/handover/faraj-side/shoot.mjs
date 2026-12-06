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
import { tables, people, franchises } from './made-up-export.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(path.resolve('package.json'))('sharp');
// `--ours` takes our pictures only (step 2.316), leaving the old site's as they are.
const oursOnly = process.argv.includes('--ours');
const clone = path.resolve(oursOnly ? '.' : (process.argv[2] ?? ''));
if (!oursOnly && !fs.existsSync(path.join(clone, 'index.html'))) {
  console.error('Give the folder of the old site’s clone.');
  process.exit(1);
}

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
