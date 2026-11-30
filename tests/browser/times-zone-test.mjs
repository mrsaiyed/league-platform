// Step 2.165 (audit H7, M19): times in one form, in the league's own zone, with the zone
// named. Against the web app on its made-up stand-in (APP_ENV=test); nothing leaves this
// computer. Builds the app first unless given --no-build.
//
// In a browser set to a zone far from the league's (Asia/Tokyo): each admin page that
// shows or takes a time (the schedule grid, the import page, the activity log, the games
// list) and each public page that shows one (the schedule, a team's page, a game's page)
// says once "Times are <zone> (<city>)."; the grid and the games list write a time as
// "6:00 PM", never "18:00", and no day as "2026-11-22".
//
// One game through every page (review L3): the league's zone is set to one that is not
// Chicago (Europe/Berlin) in League settings; the next game then reads the same time on the
// four public pages (home, schedule, a team's page, its own page) and on the admin's games
// list, and not the time it read in Chicago. The zone is set back at the end.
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

  await step('one game reads one time on every page, in a league not in Chicago', async () => {
    const context = await browser.newContext({ timezoneId: 'Asia/Tokyo' });
    const page = await context.newPage();
    const owner = await context.newPage();
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const limit = { timeout: 20_000 };
    const clock = /\b\d{1,2}:\d\d [AP]M/;
    /** The time on the row that links to game `id`, or on the game's own page. */
    const timeOn = async (address, id) => {
      await page.goto(origin + address, limit);
      await page.locator('main').first().waitFor(limit);
      const text = address.endsWith(`/games/${id}`)
        ? await page.locator('main').first().innerText(limit)
        : await page
            .locator(`main a[href*="/games/${id}"]`)
            .first()
            .evaluate((a) => (a.closest('li, tr, article') ?? a).textContent ?? '');
      return text.match(clock)?.[0] ?? `none in "${text.trim().slice(0, 80)}"`;
    };
    /** Sets the league's zone in League settings → Profile and waits for it to be saved. */
    const setZone = async (zone) => {
      // "Contact and place" is a row of the League section with its own page (step 2.267).
      await owner.goto(`${origin}${league}/admin/settings?section=league&setting=profile`, limit);
      const form = owner.locator('form[data-form="league-profile"]');
      await form.locator('input[name="timeZone"]').fill(zone, limit);
      await form.getByRole('button').click(limit);
      await owner.locator('li[data-row="profile"] [data-said="saved"]').waitFor(limit);
    };
    let changed = false;
    try {
      await page.goto(`${origin}${league}`, limit);
      // A game still to play: the first one on the home page that shows a time.
      const rows = await page
        .locator('main a[href*="/games/"]')
        .evaluateAll((links) =>
          links.map((a) => [
            a.getAttribute('href'),
            (a.closest('li, tr, article') ?? a).textContent,
          ]),
        );
      const href = rows.find(([, text]) => /\b\d{1,2}:\d\d [AP]M\b/.test(text ?? ''))?.[0];
      const id = href?.split('/games/')[1]?.split(/[/?#]/)[0] ?? '';
      note('the home page links a next game', id !== '', String(href));
      const inChicago = await timeOn(`${league}/games/${id}`, id);
      await setZone('Europe/Berlin');
      changed = true;
      // A team that plays the game: the first team page that links it.
      await page.goto(`${origin}${league}/teams`, limit);
      const teams = await page
        .locator('main a[href*="/teams/"]')
        .evaluateAll((links) => links.map((a) => new URL(a.href).pathname));
      let teamPath = null;
      for (const path of teams) {
        await page.goto(origin + path, limit);
        if ((await page.locator(`main a[href*="/games/${id}"]`).count()) > 0) {
          teamPath = path;
          break;
        }
      }
      note('a team page links the game', teamPath !== null, `${teams.length} teams`);
      const read = [];
      for (const [label, address] of [
        ['the home page', league],
        ['the schedule', `${league}/schedule`],
        ["a team's page", teamPath ?? `${league}/teams`],
        ["the game's page", `${league}/games/${id}`],
        ["the admin's games list", `${league}/admin/games`],
      ]) {
        if (label === "the admin's games list") {
          // The admin's list is read signed in.
          const t = await owner.goto(origin + address, limit).then(() =>
            owner
              .locator(`main a[href*="${id}"]`)
              .first()
              .evaluate((a) => (a.closest('li, tr, article') ?? a).textContent ?? ''),
          );
          read.push([label, t.match(clock)?.[0] ?? `none in "${t.trim().slice(0, 80)}"`]);
        } else read.push([label, await timeOn(address, id)]);
      }
      const times = read.map(([, time]) => time);
      note(
        'the game reads one time on the four public pages and the games list',
        new Set(times).size === 1 && clock.test(times[0] ?? ''),
        read.map(([label, time]) => `${label}: ${time}`).join('; '),
      );
      note(
        'that time is the league zone’s, not Chicago’s',
        times[0] !== inChicago,
        `${inChicago} in Chicago, ${times[0]} in Berlin`,
      );
      await page.goto(`${origin}${league}/schedule`, limit);
      const berlin = await namesTheZoneOnce(page, 'the schedule in Berlin');
      note(
        'the schedule names the league’s new zone',
        berlin === 'Times are Central European Time (Berlin).',
        berlin,
      );
    } finally {
      try {
        if (changed) await setZone('America/Chicago');
      } finally {
        await context.close();
      }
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
