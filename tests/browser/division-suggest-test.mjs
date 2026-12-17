// Step 2.358: Suggest divisions by distance and Use these districts (P7 §2.1, S-407, S-417,
// S-441), in a real browser at 390 wide on the made-up database with the demo-shaped league
// (APP_ENV=test, LOCAL_DATA=made-up-database, LOCAL_DEMO_LEAGUE=on). The suggestion is tried
// on the league's draft next season, 2026–27 (S-442): the same 24 schools at their invented
// points, no games. Nothing leaves this computer.
//
// 1. On the played season every school has games: each is "Has games: stays", with no Move.
// 2. Suggest 4: about 75 miles today, about 40 suggested; four groups as cards; 13 move.
// 3. One school moved by hand to another group and back: both groups' trips change, then
//    come back.
// 4. Pin one school, Suggest again: it is where it was, pinned; the hand-moved one too.
// 5. Nothing has changed before the press; Use these districts: 13 moved, longest about 40.
// 6. A school given a game (in another tab) after the suggestion: the whole save is refused,
//    the page says why above the suggestion made again, and the school stays.
// Pictures at 390 and 1280 (divisions-proposal-*.png) in DIVISION_PICTURES, else
// test-results/. Builds the app first unless given --no-build.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { demoLeague } from '../../packages/database/src/seed/demo-league-data.ts';
import {
  accessibilityProblems,
  answerNameScreen,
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

const { slug } = demoLeague;
const draft = demoLeague.draftSeason.slug;
const address = `/${slug}/admin/season/divisions?season=${draft}`;
const played = `/${slug}/admin/season/divisions?season=${demoLeague.season.slug}`;
const pictures = process.env.DIVISION_PICTURES ?? 'test-results';
mkdirSync(pictures, { recursive: true });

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

/** Each suggested group's name, its trips line and its schools, as the page shows them. */
async function groupsOf(page) {
  return page.locator('[data-suggested-group]').evaluateAll((all) =>
    all.map((g) => ({
      name: g.getAttribute('data-suggested-group'),
      trips: g.querySelector('[data-group-trips]')?.textContent?.trim() ?? '',
      teams: [...g.querySelectorAll('[data-suggested-team]')].map((li) =>
        li.getAttribute('data-suggested-team'),
      ),
    })),
  );
}
const groupOf = (groups, team) => groups.find((g) => g.teams.includes(team));
const sideways = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

if (browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const other = await context.newPage();
  other.setDefaultTimeout(60_000);

  await step("the league's owner signs in", async () => {
    await page.goto(`${origin}/signin/made-up-people`);
    const person = page.locator(`li[data-made-up-person="${demoLeague.owner.email}"]`);
    await Promise.all([
      page.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
      person.getByRole('button').first().click(),
    ]);
    if (new URL(page.url()).pathname === '/signup/password') {
      await page.getByLabel('Password').fill('a made-up chosen password');
      await Promise.all([
        page.waitForURL((url) => url.pathname !== '/signup/password'),
        page.getByRole('button', { name: 'Save and sign in' }).click(),
      ]);
      await answerNameScreen(page, 'Lark', 'Owner');
    }
  });

  await step('on the played season every school has games and stays', async () => {
    await page.goto(origin + played);
    await page.locator('[data-suggest-open]').click();
    await page.locator('[data-suggestion]').waitFor();
    const teams = page.locator('[data-suggested-team]');
    note('the played season lists 24 schools', (await teams.count()) === 24);
    note(
      'each says "Has games: stays"',
      (await page.locator('[data-suggested-team] [data-team-stays]').count()) === 24 &&
        (await page.locator('[data-suggested-team] [data-team-stays]').first().innerText()) ===
          'Has games: stays',
    );
    note(
      'and none has Move or Pin',
      (await page.locator('[data-move-form]').count()) === 0 &&
        (await page.locator('[data-pin]').count()) === 0,
    );
  });

  // Today's divisions on the plain page, to prove nothing changes before the press.
  const today = async () => {
    await other.goto(origin + address);
    return other
      .locator('[data-division]:has([data-division-teams])')
      .evaluateAll((all) =>
        all.map(
          (d) =>
            `${d.getAttribute('data-division')}: ${d.querySelector('[data-division-teams]')?.textContent?.trim()}`,
        ),
      );
  };
  let before = [];
  let first = [];

  await step('suggest 4: the comparison, four cards, 13 move', async () => {
    before = await today();
    note(
      'the draft season has its four divisions, each naming its schools',
      before.length === 4 &&
        demoLeague.divisions.every((d) =>
          d.teams.every((t) =>
            before.some((b) => b.startsWith(`${d.name}:`) && b.includes(t.name)),
          ),
        ),
      before.join(' | '),
    );
    await page.goto(origin + address);
    await page.locator('[data-suggest-open]').click();
    await page.locator('[data-suggest-count]').fill('4');
    await page.locator('form.admin-suggest-ask input[name=even][type=checkbox]').check();
    await page.locator('[data-suggest-make]').click();
    await page.locator('[data-suggested-group]').first().waitFor();
    const compare = (await page.locator('[data-suggest-compare]').innerText()).trim();
    note(
      'it says about 75 miles today, about 40 suggested',
      compare === 'Longest trip: about 75 miles today, about 40 miles suggested.',
      compare,
    );
    first = await groupsOf(page);
    note('four groups', first.length === 4, JSON.stringify(first.map((g) => g.name)));
    note(
      'of six schools each',
      first.every((g) => g.teams.length === 6),
      first.map((g) => g.teams.length).join(),
    );
    const moved = (await page.locator('[data-suggest-moved]').innerText()).trim();
    note(
      '13 schools move, and nothing changes until the press',
      /^13 schools move\. Nothing changes until you press Use these districts\.$/u.test(moved),
      moved,
    );
    note(
      'a school that moves says where from',
      (await page.locator('[data-team-from]').count()) === 13,
      String(await page.locator('[data-team-from]').count()),
    );
    // The groups are cards, as in the design's picture.
    const card = await page
      .locator('[data-suggested-group]')
      .first()
      .evaluate((g) => {
        const s = getComputedStyle(g);
        return {
          radius: parseFloat(s.borderTopLeftRadius),
          border: s.borderTopStyle,
          background: s.backgroundColor,
          page: getComputedStyle(document.body).backgroundColor,
        };
      });
    note(
      'each group is a card: rounded, bordered, set off from the page',
      card.radius > 0 && card.border !== 'none' && card.background !== 'rgba(0, 0, 0, 0)',
      JSON.stringify(card),
    );
    note('390: nothing is wider than the screen', !(await sideways(page)));
    await page.locator('[data-suggestion]').screenshot({
      path: path.join(pictures, 'divisions-proposal-390.png'),
    });
    const problems = await accessibilityProblems(page);
    note('accessibility: the suggestion', problems.length === 0, problems.join('; '));
  });

  // Rushfennel STEM is the far west school: moving it changes both groups' longest trips.
  const mover = 'Rushfennel STEM';
  let from = '';
  let to = '';
  await step('a school moved by hand and back: both groups change, then come back', async () => {
    const start = await groupsOf(page);
    from = groupOf(start, mover)?.name ?? '';
    to = start.find((g) => g.name !== from)?.name ?? '';
    const row = page.locator(`[data-suggested-team="${mover}"]`);
    await row.locator('[data-move] > summary').click();
    await row.locator('[data-move-form] select[name=moveTo]').selectOption({ label: to });
    await row.locator('[data-move-form] button').click();
    await page.locator(`[data-suggested-group="${to}"] [data-suggested-team="${mover}"]`).waitFor();
    const after = await groupsOf(page);
    note(`${mover} is now in ${to}`, groupOf(after, mover)?.name === to);
    for (const name of [from, to]) {
      const was = start.find((g) => g.name === name)?.trips;
      const now = after.find((g) => g.name === name)?.trips;
      note(
        `${name}'s trips change when ${mover} moves`,
        was !== now && now !== '',
        `${was} → ${now}`,
      );
    }
    const back = page.locator(`[data-suggested-team="${mover}"]`);
    await back.locator('[data-move] > summary').click();
    await back.locator('[data-move-form] select[name=moveTo]').selectOption({ label: from });
    await back.locator('[data-move-form] button').click();
    await page
      .locator(`[data-suggested-group="${from}"] [data-suggested-team="${mover}"]`)
      .waitFor();
    const again = await groupsOf(page);
    note(`${mover} is back in ${from}`, groupOf(again, mover)?.name === from);
    for (const name of [from, to]) {
      const was = start.find((g) => g.name === name)?.trips;
      const now = again.find((g) => g.name === name)?.trips;
      note(`${name}'s trips come back when ${mover} moves back`, was === now, `${was} → ${now}`);
    }
  });

  await step('Pin and Suggest again keep the pinned and the hand-moved', async () => {
    // What Suggest again alone would give (in the other tab), so the pinned and the
    // hand-moved schools are ones it would have put elsewhere: kept only by being held.
    const start = await groupsOf(page);
    const href = await page.locator('[data-suggest-again]').getAttribute('href');
    await other.goto(origin + href);
    await other.locator('[data-suggested-group]').first().waitFor();
    const alone = await groupsOf(other);
    const shifted = start
      .flatMap((g) => g.teams)
      .filter((t) => t !== mover && groupOf(alone, t)?.name !== groupOf(start, t)?.name);
    note('Suggest again alone puts a school elsewhere', shifted.length >= 1, shifted.join());
    const pinned = shifted[0] ?? '';
    const where = groupOf(start, pinned)?.name;
    await page.locator(`[data-suggested-team="${pinned}"] [data-pin]`).click();
    await page.locator(`[data-suggested-team="${pinned}"] [data-team-pinned]`).waitFor();
    // A second school moved by hand to a group Suggest again alone would not give it.
    const held = start.flatMap((g) => g.teams).find((t) => t !== mover && t !== pinned) ?? '';
    const heldTo =
      start.find(
        (g) => g.name !== groupOf(start, held)?.name && g.name !== groupOf(alone, held)?.name,
      )?.name ?? '';
    const row = page.locator(`[data-suggested-team="${held}"]`);
    await row.locator('[data-move] > summary').click();
    await row.locator('[data-move-form] select[name=moveTo]').selectOption({ label: heldTo });
    await row.locator('[data-move-form] button').click();
    await page
      .locator(`[data-suggested-group="${heldTo}"] [data-suggested-team="${held}"]`)
      .waitFor();
    const arr = new URL(page.url()).searchParams.get('arr');
    await page.locator('[data-suggest-again]').click();
    await page.waitForURL((url) => url.searchParams.get('arr') !== arr);
    await page.locator('[data-suggested-group]').first().waitFor();
    const after = await groupsOf(page);
    note(
      `the pinned ${pinned} is where it was after Suggest again`,
      groupOf(after, pinned)?.name === where,
      `${where} → ${groupOf(after, pinned)?.name}`,
    );
    note(
      'and still says Pinned',
      (await page.locator(`[data-suggested-team="${pinned}"] [data-team-pinned]`).count()) === 1,
    );
    note(
      `the hand-moved ${held} is kept in ${heldTo}`,
      groupOf(after, held)?.name === heldTo,
      `${groupOf(after, held)?.name}`,
    );
    note(`and ${mover}, moved back by hand, in ${from}`, groupOf(after, mover)?.name === from);
  });

  await step('nothing changes before the press; Use these districts moves 13', async () => {
    note(
      "today's divisions are as they were before the press",
      JSON.stringify(await today()) === JSON.stringify(before),
    );
    await page.goto(origin + address);
    await page.locator('[data-suggest-open]').click();
    await page.locator('[data-suggested-group]').first().waitFor();
    note(
      'the first suggestion is drawn again the same',
      JSON.stringify(await groupsOf(page)) === JSON.stringify(first),
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    note('1280: nothing is wider than the screen', !(await sideways(page)));
    await page.locator('[data-suggestion]').screenshot({
      path: path.join(pictures, 'divisions-proposal-1280.png'),
    });
    await page.setViewportSize({ width: 390, height: 900 });
    await Promise.all([
      page.waitForURL((url) => url.searchParams.has('used')),
      page.getByRole('button', { name: 'Use these districts' }).click(),
    ]);
    const used = page.locator('[data-suggestion-used]');
    note(
      'it says 13 schools moved',
      (await used.getAttribute('data-suggestion-used')) === '13' &&
        (await used.innerText()).trim() === 'Done: 13 schools moved.',
      await used.innerText(),
    );
    const now = await today();
    const placed = new Map(first.flatMap((g) => g.teams.map((t) => [t, g.name])));
    const lines = now.join(' | ');
    note(
      'every school is in its suggested division',
      [...placed].every(([team, name]) =>
        now.some((d) => d.startsWith(`${name}:`) && d.includes(team)),
      ),
      lines,
    );
    const miles =
      (await other.locator('[data-division-travel]').allInnerTexts())
        .join(' ')
        .match(/about (\d+) miles/gu)
        ?.map((m) => Number(m.replace(/\D/gu, ''))) ?? [];
    note(
      'the longest trip of any division is now about 40 miles',
      Math.max(...miles) === 40,
      miles.join(),
    );
  });

  await step('a game added after the suggestion refuses the whole save', async () => {
    await page.goto(origin + address);
    await page.locator('[data-suggest-open]').click();
    await page.locator('[data-suggested-group]').first().waitFor();
    // A hand move, so the save would move a school.
    const start = await groupsOf(page);
    const home = groupOf(start, mover)?.name ?? '';
    const away = start.find((g) => g.name !== home)?.name ?? '';
    const row = page.locator(`[data-suggested-team="${mover}"]`);
    await row.locator('[data-move] > summary').click();
    await row.locator('[data-move-form] select[name=moveTo]').selectOption({ label: away });
    await row.locator('[data-move-form] button').click();
    await page
      .locator(`[data-suggested-group="${away}"] [data-suggested-team="${mover}"]`)
      .waitFor();
    const moving = (await page.locator('[data-suggest-moved]').innerText()).trim();
    note('the hand move makes one school move', moving.startsWith('1 school moves.'), moving);
    const saved = await today();
    // Another tab: the school is given a game in the draft season's schedule.
    await other.goto(`${origin}/${slug}/admin/schedule?season=${draft}`);
    const add = other.locator('details[data-add-game="none"]');
    await add.locator('summary').click();
    await add.locator('select[name=homeTeamId]').selectOption({ label: mover });
    const opponent = start.flatMap((g) => g.teams).find((t) => t !== mover) ?? '';
    await add.locator('select[name=awayTeamId]').selectOption({ label: opponent });
    await add.locator('input[name=date]').fill('2026-12-04');
    await add.locator('input[name=time]').fill('18:00');
    await add.getByRole('button', { name: 'Add game' }).click();
    await other.locator('#saved').waitFor();
    const asked = page.url();
    await Promise.all([
      page.waitForURL((url) => url.href !== asked),
      page.getByRole('button', { name: 'Use these districts' }).click(),
    ]);
    const refused = page.locator('[data-suggestion-refused]');
    note(
      'the page says why: a team got a game',
      (await refused.count()) === 1 &&
        (await refused.getAttribute('data-suggestion-refused')) === 'team-has-games',
      page.url(),
    );
    note(
      'above the suggestion made again',
      (await refused.count()) === 1 &&
        (await page.locator('[data-suggested-group]').count()) === 4 &&
        (await refused.evaluate(
          (r) =>
            (r.compareDocumentPosition(document.querySelector('[data-suggested-group]')) &
              Node.DOCUMENT_POSITION_FOLLOWING) !==
            0,
        )),
    );
    note(
      `${mover} now says "Has games: stays"`,
      (await page.locator(`[data-suggested-team="${mover}"] [data-team-stays]`).count()) === 1,
    );
    note('nothing was saved', JSON.stringify(await today()) === JSON.stringify(saved));
    note('no "Done" line', (await page.locator('[data-suggestion-used]').count()) === 0);
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Division suggestion browser test failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Division suggestion browser test passed: ${checked.length} checks in a real browser.`);
