// Step 2.362: the walk by place, closing (P7 §2.1, §4.1; S-19, S-404 to S-418), by touch at
// a phone's size (390 wide) in a real browser on the made-up database with the demo-shaped
// league (APP_ENV=test, LOCAL_DATA=made-up-database, LOCAL_DEMO_LEAGUE=on). The league's
// owner goes by taps from Admin home, never by typing an address, on the draft season
// 2026–27 (S-442: the same 24 schools at their invented points, no games):
//
// 1. Admin home → the season picker → Teams: "Districts: check the trips, or suggest by
//    distance" leads to the Districts page (the front door on Teams).
// 2. Admin home → Season settings: its Districts button leads there too.
// 3. Teams → "Where schools are": a pasted list (a school's name, then a ZIP code) saves 24
//    places; "Next: check your districts" appears, and leads to the Districts page.
// 4. A school's place, typed in its own box and saved.
// 5. Districts: District 4 warned, about 75 miles, with a rough time.
// 6. Suggest districts (4, even), then Use these districts.
// 7. Admin home → Schedule: generate with travel; "A gym in between?"; Play it there.
// 8. A visitor (signed out, scripts off) opens every public page of the league: the pages
//    the address helper builds without a value, and every page linked from them under the
//    league (each team, each game, each player...). None holds a place, a ZIP code, a point
//    or a mile figure of any team; the towns, ZIP codes and points are read from the seed's
//    own data. The check is proved able to fail: one team is renamed by hand (the owner's
//    team form, in this test only) to print its school's town, its public page must then
//    fail the check, and it passes again once the name is put back.
//
// A picture of each stop at 390 goes to test-results/walk-by-place/ (WALK_PICTURES names
// another folder). Builds the app first unless given --no-build.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { leaguePages, leagueUrl } from '@srleagues/core';
import { demoLeague } from '../../packages/database/src/seed/demo-league-data.ts';
import { pointOfMiles, townOf } from '../../packages/database/src/seed/demo-places.ts';
import { demoSchoolsToPlace } from '../../packages/database/src/seed/seed-demo-league.ts';
import { phone } from './first-test-walk.mjs';
import {
  answerNameScreen,
  buildNext,
  freePort,
  launch,
  openStaffMenu,
  openTeamPart,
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
  if (failures.length > 0) return;
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${whatWentWrong(error)}`);
  }
};

const { slug } = demoLeague;
const league = { slug };
const draft = demoLeague.draftSeason.slug;
const pictures = process.env.WALK_PICTURES ?? path.join('test-results', 'walk-by-place');
mkdirSync(pictures, { recursive: true });

// The seed's own schools (step 2.361): each one's made-up town, its gym's ZIP code and point.
const schools = demoSchoolsToPlace(demoLeague);
// ZIP codes the bundled tables know (as where-schools-test pastes), one a school.
const pastedZips =
  '76501 76502 76504 76511 76513 76518 76519 76520 76522 76523 76524 76525 76527 76528 76530 76531 76534 76537 76538 76539 76541 76542 76543 76544'.split(
    ' ',
  );
const typedZip = '76548';
const pasted = schools.map((school, i) => `${school.name}, ${pastedZips[i]}`).join('\n');

/** What no public page may hold: each school's town, ZIP codes and point, and mile figures. */
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const decimals = (n) => escaped((Math.trunc(Math.abs(n) * 1000) / 1000).toFixed(3));
const forbidden = [
  ...schools.flatMap((school) => {
    const point = pointOfMiles(school.miles);
    return [
      { what: `${school.name}'s town`, html: new RegExp(escaped(townOf(school.name)), 'u') },
      {
        what: `${school.name}'s ZIP code`,
        html: new RegExp(`(?<![\\w-])${school.postalCode}(?![\\w-])`, 'u'),
      },
      {
        what: `${school.name}'s latitude`,
        html: new RegExp(`(?<!\\d)${decimals(point.lat)}`, 'u'),
      },
      {
        what: `${school.name}'s longitude`,
        html: new RegExp(`(?<!\\d)${decimals(point.lon)}`, 'u'),
      },
    ];
  }),
  ...[...pastedZips, typedZip].map((zip) => ({
    what: `the pasted ZIP code ${zip}`,
    html: new RegExp(`(?<![\\w-])${zip}(?![\\w-])`, 'u'),
  })),
  { what: 'a mile figure', text: /\d\s*(?:mi|miles)\b/iu },
];
note(
  'the seed gives 24 schools, each with a town, a ZIP code and a point',
  schools.length === 24 && schools.every((s) => /^\d{5}$/u.test(s.postalCode)),
);

/** What a page holds that it must not: the names of what was found (empty when nothing). */
function leaksOf(html, text) {
  return forbidden
    .filter((f) => (f.html !== undefined ? f.html.test(html) : f.text.test(text)))
    .map((f) => f.what);
}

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
    LOCAL_DEMO_LEAGUE: 'on',
    PUBLIC_BASE_URL: origin,
  });
  await step('starting the server on the made-up database and the browser', async () => {
    await waitFor(`${origin}/`, server, [{ address: `/${slug}/standings` }]);
    browser = await launch();
  });
}

const sideways = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
/** Taps, and waits for the page the tap leads to. */
const tapTo = async (page, locator, where) => {
  await Promise.all([page.waitForURL(where), locator.tap()]);
};
const picture = async (page, name, locator) => {
  note(`${name}: nothing wider than the screen at 390`, !(await sideways(page)));
  // The page's main part, so the admin bar that stays at the top is not drawn mid-picture.
  await (locator ?? page.locator('main')).screenshot({
    path: path.join(pictures, `${name}-390.png`),
  });
};
const onDivisions = new RegExp(`/${slug}/admin/season/divisions\\?season=${draft}$`, 'u');

if (browser) {
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const adminHome = async () => {
    await openStaffMenu(page);
    await tapTo(
      page,
      page.locator('nav').getByRole('link', { name: 'Home', exact: true }).first(),
      /\/admin(\?season=[a-z0-9-]+)?$/u,
    );
  };
  const staffLink = async (name, where) => {
    await openStaffMenu(page);
    await tapTo(page, page.locator('nav').getByRole('link', { name, exact: true }).first(), where);
  };

  await step("the league's owner signs in and opens Admin home", async () => {
    await page.goto(`${origin}/signin/made-up-people`);
    const person = page.locator(`li[data-made-up-person="${demoLeague.owner.email}"]`);
    await Promise.all([
      page.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
      person.getByRole('button').first().tap(),
    ]);
    if (new URL(page.url()).pathname === '/signup/password') {
      await page.getByLabel('Password').fill('a made-up chosen password');
      await Promise.all([
        page.waitForURL((url) => url.pathname !== '/signup/password'),
        page.getByRole('button', { name: 'Save and sign in' }).tap(),
      ]);
      await answerNameScreen(page, 'Lark', 'Owner');
    }
    // The one address typed: Admin home, where the walk starts.
    await page.goto(origin + leagueUrl(league, 'admin'));
    // The draft season, by the admin frame's picker.
    await Promise.all([
      page.waitForURL(new RegExp(`season=${draft}`, 'u')),
      page.locator('[data-admin-season] select[name="season"]').selectOption(draft),
    ]);
  });

  await step('Teams: "Districts: check the trips, or suggest by distance"', async () => {
    await staffLink('Teams', new RegExp(`/admin/teams\\?season=${draft}$`, 'u'));
    const link = page.locator('main [data-divisions-link]');
    note(
      'Teams has the line beside "Where schools are"',
      (await link.innerText()).trim() === 'Districts: check the trips, or suggest by distance',
      await link.innerText(),
    );
    await tapTo(page, link, onDivisions);
    note('it opens the Districts page', (await page.locator('h1').innerText()) === 'Districts');
  });

  await step('Season settings: its Districts button', async () => {
    await adminHome();
    await staffLink('Season settings', /\/admin\/season(\?|$)/u);
    let button = page.locator('main a[data-divisions-link]');
    if ((await button.count()) === 0) {
      // The settings list first, then its Season section (step 2.267).
      await tapTo(page, page.locator('main li[data-row="season"] a').first(), /section=season/u);
      button = page.locator('main a[data-divisions-link]');
    }
    note('the button says "Districts"', (await button.innerText()).trim() === 'Districts');
    await tapTo(page, button, onDivisions);
  });

  await step('"Where schools are": the places pasted', async () => {
    await adminHome();
    await staffLink('Teams', new RegExp(`/admin/teams\\?season=${draft}$`, 'u'));
    await tapTo(
      page,
      page.locator('main').getByRole('link', { name: 'Where schools are', exact: true }),
      /\/admin\/teams\/places/u,
    );
    await page.getByLabel('The list').fill(pasted);
    await Promise.all([
      page.waitForURL(/\/admin\/teams\/places/u),
      page.getByRole('button', { name: 'Save the list' }).tap(),
    ]);
    await page.getByText('Saved 24 places.').waitFor();
    const count = (await page.locator('[data-places-count]').innerText()).trim();
    note('"24 of 24 schools have a place"', count === '24 of 24 schools have a place', count);
    const next = page.locator('main [data-divisions-link]');
    note(
      '"Next: check your districts" is there',
      (await next.innerText()).trim() === 'Next: check your districts',
    );
    await picture(page, '1-where-schools');
  });

  const placeSchool = schools[0].name;
  await step("a school's place, in its own box", async () => {
    const row = page.locator(`[data-place-school="${placeSchool}"]`);
    await row.getByRole('textbox').fill(typedZip);
    await row.getByRole('button', { name: 'Save the place' }).tap();
    await row.getByText(`Saved: ${typedZip}`).waitFor();
    note(
      `${placeSchool} keeps ${typedZip}`,
      (await row.locator('[data-place-kept]').getAttribute('data-found')) === 'yes',
    );
    await picture(page, '2-school-place', row);
  });

  await step('Districts: District 4 warned, about 75 miles', async () => {
    await tapTo(page, page.locator('main [data-divisions-link]'), onDivisions);
    await page.locator('[data-dot-picture]').waitFor();
    const four = page.locator('[data-division="District 4"]').first();
    const warning = (await four.locator('[data-travel="warning"]').innerText()).trim();
    note(
      'District 4: about 75 miles, Vantmesa Collegiate and Rushfennel STEM, roughly 2 hours',
      /^District 4: about 75 miles, (Vantmesa Collegiate to Rushfennel STEM|Rushfennel STEM to Vantmesa Collegiate) \(roughly 2 hours by car\)\./u.test(
        warning,
      ),
      warning,
    );
    await picture(page, '3-districts');
  });

  let district = '';
  await step('Suggest districts, then Use these districts', async () => {
    await page.locator('[data-suggest-open]').tap();
    await page.locator('[data-suggest-count]').fill('4');
    await page.locator('form.admin-suggest-ask input[name=even][type=checkbox]').check();
    await page.locator('[data-suggest-make]').tap();
    await page.locator('[data-suggested-group]').first().waitFor();
    const compare = (await page.locator('[data-suggest-compare]').innerText()).trim();
    note(
      '"Longest trip: about 75 miles today, about 40 miles suggested."',
      compare === 'Longest trip: about 75 miles today, about 40 miles suggested.',
      compare,
    );
    note('four suggested districts', (await page.locator('[data-suggested-group]').count()) === 4);
    district =
      (await page
        .locator('[data-suggested-group]')
        .filter({ has: page.locator('[data-suggested-team="Rushfennel STEM"]') })
        .getAttribute('data-suggested-group')) ?? '';
    await picture(page, '4-suggest', page.locator('[data-suggestion]'));
    await Promise.all([
      page.waitForURL(/\/admin\/season\/divisions/u),
      page.getByRole('button', { name: 'Use these districts' }).tap(),
    ]);
    const used = page.locator('[data-suggestion-used]');
    await used.waitFor();
    note('the districts are used', (await used.innerText()).trim() !== '');
    await picture(page, '5-used');
  });

  await step('Schedule: generate with travel, and Play it there', async () => {
    await adminHome();
    await staffLink('Schedule', new RegExp(`/admin/schedule\\?season=${draft}$`, 'u'));
    const details = page.locator('[data-generate-form]');
    if (!(await details.evaluate((d) => d.open))) await details.locator('summary').first().tap();
    const card = details.locator('[data-travel-card]');
    note(
      'the Travel card: share long trips, and a gym in between',
      (await card.locator('[data-travel-switch=share]').isChecked()) &&
        (await card.locator('[data-travel-switch=gym]').isChecked()),
    );
    const form = page.locator('[data-generate-form] form');
    await form.locator('#generate-first-date').fill('2027-01-05');
    await form.locator('#generate-last-date').fill('2027-02-26');
    for (const day of ['0', '1', '2', '3', '4', '5', '6']) {
      await form.locator(`input[name=playingDay][value="${day}"]`).uncheck();
    }
    await form.locator('input[name=playingDay][value="2"]').check();
    await form.locator('input[name=playingDay][value="5"]').check();
    await form.locator('#generate-times').fill('6:00 PM');
    await form.locator('input[name=timesEachPair]').fill('1');
    await form.locator('input[name=rule][value=keepGamesWithinDivision]').check();
    await form.locator('[data-generate-submit]').tap();
    await page.locator('[data-generation=done] [data-travel-result]').waitFor();
    const group = page
      .locator('[data-travel-group]')
      .filter({ has: page.locator('h4', { hasText: district }) });
    const line = (await group.locator('[data-travel-long-line]').innerText()).trim();
    note('"All 3 long trips are on Fridays."', line === 'All 3 long trips are on Fridays.', line);
    await picture(page, '6-generate', page.locator('[data-travel-result]'));
    const offer = page.locator('[data-gym-offer]').filter({
      hasText: /Pebblewick Charter v Rushfennel STEM|Rushfennel STEM v Pebblewick Charter/u,
    });
    note('"A gym in between?" for Pebblewick v Rushfennel', (await offer.count()) === 1);
    // The split (S-445, round 2): whoever visits makes the 35-mile trip, Pebblewick's cut to
    // about 15 miles or Rushfennel's to about 25.
    const split = (await offer.locator('[data-gym-saving]').innerText()).trim();
    note(
      '"… drive goes from about 35 to about 15 (or 25) miles"',
      /^(Pebblewick Charter's drive goes from about 35 to about 15 miles; Rushfennel STEM drives about 25 miles\.|Rushfennel STEM's drive goes from about 35 to about 25 miles; Pebblewick Charter drives about 15 miles\.)$/u.test(
        split,
      ),
      split,
    );
    const game = (await offer.getAttribute('data-gym-offer')) ?? '';
    await offer.locator('[data-play-there]').tap();
    await page.locator(`[data-gym-offer="${game}"]`).waitFor({ state: 'detached' });
    const moved = page.locator(`[data-game="${game}"]`);
    await moved.waitFor();
    note(
      'the game is at Umberfell Prep Gym',
      (await moved.innerText()).includes('Umberfell Prep Gym'),
    );
    await picture(page, '7-play-there', moved);
  });

  // 8. Every public page, as a visitor with scripts off: the raw page as sent, and its text.
  const visitor = await browser.newContext({ ...phone, javaScriptEnabled: false });
  const look = await visitor.newPage();
  look.setDefaultTimeout(60_000);
  const read = async (address) => {
    const response = await look.goto(origin + address, { waitUntil: 'domcontentloaded' });
    const html = (await response?.text()) ?? '';
    const text = await look.locator('body').innerText();
    return { status: response?.status() ?? 0, html, text, url: new URL(look.url()) };
  };
  const leagueBase = `/${slug}`;
  const isPublic = (url) => {
    if (url.origin !== origin) return false;
    const [first, second] = url.pathname.split('/').slice(1);
    if (`/${first}` !== leagueBase) return false;
    const privatePaths = Object.values(leaguePages)
      .filter((spec) => spec.level === 'private' || spec.path[0] === 'logos')
      .map((spec) => spec.path[0]);
    return second === undefined || second === '' || !privatePaths.includes(second);
  };
  const opened = new Map();
  const leaks = [];
  await step('a visitor opens every public page of the league', async () => {
    // The pages the address helper builds without a value of their own.
    const start = Object.entries(leaguePages)
      .filter(([, spec]) => spec.level !== 'private' && !spec.path.some((p) => p.startsWith(':')))
      .map(([name]) => leagueUrl(league, name));
    const queue = [...new Set(start)];
    while (queue.length > 0) {
      const address = queue.shift();
      if (opened.has(address)) continue;
      if (opened.size >= 1500) throw new Error('over 1500 public pages: the crawl did not end');
      const page = await read(address);
      opened.set(address, page.status);
      if (page.status !== 200) continue;
      const found = leaksOf(page.html, page.text);
      if (found.length > 0) leaks.push(`${address}: ${found.join(', ')}`);
      const links = await look
        .locator('a[href]')
        .evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? ''));
      for (const href of links) {
        const url = new URL(href, origin + address);
        if (!isPublic(url)) continue;
        const next = url.pathname + url.search;
        if (!opened.has(next) && !queue.includes(next)) queue.push(next);
      }
    }
    const shown = [...opened].filter(([, status]) => status === 200).map(([a]) => a);
    const teamPages = shown.filter((a) => /^\/[^/]+\/teams\/[^/?]+/u.test(a));
    const gamePages = shown.filter((a) => /^\/[^/]+\/games\/[^/?]+/u.test(a));
    note(
      'the home, schedule and standings were opened',
      ['home', 'schedule', 'standings'].every((p) => shown.includes(leagueUrl(league, p))),
    );
    note(
      'each of the 24 teams has its page opened',
      new Set(teamPages.map((a) => a.split('?')[0])).size >= 24,
      String(teamPages.length),
    );
    note('game pages were opened', gamePages.length > 0, String(gamePages.length));
    note(
      'no public page holds a place, ZIP code, point or mile figure',
      leaks.length === 0,
      leaks.join('; '),
    );
    console.log(
      `Opened ${opened.size} public addresses (${shown.length} pages, ${teamPages.length} team, ${gamePages.length} game).`,
    );
  });

  // The check can fail: a team renamed by hand to print its school's town (this test only).
  await step("the check fails when a team's page prints its place", async () => {
    const school = schools.find((s) => s.name === 'Rushfennel STEM') ?? schools[1];
    const town = townOf(school.name);
    // The played season's team, by taps: Admin home → the picker → Teams → the team.
    await adminHome();
    await Promise.all([
      page.waitForURL(new RegExp(`season=${demoLeague.season.slug}`, 'u')),
      page
        .locator('[data-admin-season] select[name="season"]')
        .selectOption(demoLeague.season.slug),
    ]);
    await staffLink('Teams', /\/admin\/teams/u);
    const rename = async (name) => {
      const details = page.locator('form[data-form=team-details]');
      await details.locator('input[name=name]').fill(name);
      await details.getByRole('button', { name: 'Save team details' }).tap();
      await page
        .locator('#team-details [role=status]', { hasText: `Saved: the details of ${name}.` })
        .waitFor();
    };
    await tapTo(
      page,
      page.locator(`main [data-team-row]`).filter({ hasText: school.name }).locator('a').first(),
      /\/admin\/teams\/[^/]+/u,
    );
    if ((await page.locator('form[data-form=team-details]').count()) === 0) {
      await openTeamPart(page, 'details');
    }
    await rename(`${school.name} ${town}`);
    const teamPage = [...opened.keys()].find(
      (a) =>
        /^\/[^/]+\/teams\/[^/?]+$/u.test(a) && a.includes(school.name.split(' ')[0].toLowerCase()),
    );
    note('the team has a public page found by the walk', teamPage !== undefined);
    const shown = await read(teamPage ?? '/');
    const found = leaksOf(shown.html, shown.text);
    note(
      'with its town printed, the check fails on that page, naming the town',
      found.includes(`${school.name}'s town`),
      found.join(', '),
    );
    await rename(school.name);
    const back = await read(teamPage ?? '/');
    note('put back, the page passes again', leaksOf(back.html, back.text).length === 0);
  });

  await visitor.close();
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Walk by place browser test failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Walk by place browser test passed: ${checked.length} checks in a real browser.`);
