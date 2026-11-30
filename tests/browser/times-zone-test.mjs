// Step 2.165 (audit H7, M19): times in one form, in the league's own zone, with the zone
// named. Against the web app on its made-up stand-in (APP_ENV=test); nothing leaves this
// computer. Builds the app first unless given --no-build.
//
// In a browser set to a zone far from the league's (Asia/Tokyo): each admin page that
// shows or takes a time (the schedule grid, the import page, the activity log, the games
// list) and each public page that shows one (the schedule, a team's page, a game's page)
// says once "Times are <zone> (<city>)."; the grid and the games list write a time as
// "6:00 PM", never "18:00", and no day as "2026-11-22".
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
const step = async (name, run) => {
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${whatWentWrong(error)}`);
  }
};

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
const league = '/north-valley';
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

/** The zone line: one on the page, in the words of a zone and its city. */
const zoneLine = /^Times are [A-Z][^()]+ \([A-Z][^()]+\)\.$/;
async function namesTheZoneOnce(page, label) {
  const lines = (await page.locator('[data-times-zone]').allTextContents()).map((s) => s.trim());
  note(`${label} names the zone once`, lines.length === 1, `${lines.length} lines`);
  note(`${label} names the zone in words`, zoneLine.test(lines[0] ?? ''), lines[0]);
  return lines[0];
}
/** The page's own words (not its form fields' values): no 24-hour time, no ISO day. */
async function writesTimesOneWay(page, label) {
  const words = await page.locator('main').innerText();
  const clock = words.match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b(?! ?[AP]M)/);
  const day = words.match(/\b20\d\d-\d\d-\d\d\b/);
  note(`${label} writes no time as "18:00"`, clock === null, clock?.[0]);
  note(`${label} writes no day as "2026-11-22"`, day === null, day?.[0]);
  note(`${label} writes a time as "6:00 PM"`, /\b\d{1,2}:\d\d [AP]M\b/.test(words));
}

if (browser) {
  await step('the admin pages, in a browser in another zone', async () => {
    const context = await browser.newContext({ timezoneId: 'Asia/Tokyo' });
    try {
      await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
      const page = await context.newPage();
      const said = [];
      for (const [label, address, times] of [
        ['the schedule grid', `${league}/admin/schedule`, true],
        ['the games list', `${league}/admin/games`, true],
        ['the import page', `${league}/admin/schedule/import`, false],
        ['the activity log', `${league}/admin/settings/activity`, false],
      ]) {
        const response = await page.goto(origin + address);
        note(`${label} opens`, response?.status() === 200, String(response?.status()));
        await page.locator('main').first().waitFor();
        said.push(await namesTheZoneOnce(page, label));
        if (times) await writesTimesOneWay(page, label);
      }
      note('every admin page names the same zone', new Set(said).size === 1, said.join(' / '));
    } finally {
      await context.close();
    }
  });

  await step('the public pages, in a browser in another zone', async () => {
    const context = await browser.newContext({ timezoneId: 'Asia/Tokyo' });
    try {
      const page = await context.newPage();
      await page.goto(`${origin}${league}/schedule`);
      await page.locator('main').first().waitFor();
      const zone = await namesTheZoneOnce(page, 'the public schedule');
      await writesTimesOneWay(page, 'the public schedule');
      const gameHref = await page.locator('main a[href*="/games/"]').first().getAttribute('href');
      await page.goto(`${origin}${league}/teams`);
      const teamHref = await page.locator('main a[href*="/teams/"]').first().getAttribute('href');
      for (const [label, href] of [
        ["a game's page", gameHref],
        ["a team's page", teamHref],
      ]) {
        note(`${label} is linked from the schedule`, typeof href === 'string');
        if (typeof href !== 'string') continue;
        await page.goto(new URL(href, origin).href);
        await page.locator('main').first().waitFor();
        note(`${label} names the league's zone`, (await namesTheZoneOnce(page, label)) === zone);
      }
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Times and zone browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Times and zone browser check passed: ${checked.length} checks in a real browser.`);
