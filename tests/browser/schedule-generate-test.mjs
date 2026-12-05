// Step 2.74 part 3: "Generate a schedule" in a real browser, on the web app's made-up
// stand-in (APP_ENV=test), whose stand-in worker runs the `schedule.generate` job with core's
// own pass a moment after the request, as the worker would. Nothing leaves this computer.
// On the empty made-up league, at 390 wide:
// - with no venue, the panel says to add one first, with its link;
// - a venue of two courts and twelve teams are added on their own screens;
// - with scripts off, the form posts, the waiting page offers "Check again", and it leads to
//   the generated season: 132 games (each pair twice), the skip date and the team request
//   kept, the fairness report for all twelve teams;
// - with scripts on, three games are ticked to keep and "Generate again" is pressed: the
//   three are exactly where they were and the rest moved; the report shows;
// - a request refused (a second tab sent its form after the draft changed) keeps what was
//   typed in it;
// - the list of games to keep is folded round by round, and nothing scrolls sideways.
import {
  accessibilityProblems,
  axeProblems,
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
  if (failures.length > 0) return;
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${whatWentWrong(error)}`);
  }
};

const phone = { width: 390, height: 844 };
const league = 'still-waters';
const owner = 'local-owner-token';
const teamNames = [
  'Alders',
  'Beeches',
  'Cypresses',
  'Dogwoods',
  'Elders',
  'Firs',
  'Ginkgos',
  'Hazels',
  'Ivies',
  'Jacarandas',
  'Kapoks',
  'Lindens',
];
const skipDate = '2027-04-04';
const askedOff = '2027-01-10';
/** A day as the grid writes it: "Sun, Jan 10". */
const dayText = (iso) =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T12:00:00Z`));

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
const scheduleAt = `${origin}/${league}/admin/schedule`;

if (built) {
  server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
  });
  await step('starting the server and the browser', async () => {
    const cookie = `srl_session=${owner}`;
    await waitFor(`${origin}/`, server, [
      { address: `/${league}/admin/schedule`, cookie },
      { address: `/${league}/admin/teams`, cookie },
      { address: `/${league}/admin/schedule/venues`, cookie },
    ]);
    browser = await launch();
  });
}

async function signedIn(options = {}) {
  const context = await browser.newContext({ viewport: phone, ...options });
  await context.addCookies([{ name: 'srl_session', value: owner, url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return page;
}
const sideways = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
/** Each game to keep: its id and its line (the game, its day, time and court). */
const lockLines = (page) =>
  page.$$eval('input[data-lock]', (boxes) =>
    boxes.map((box) => [box.value, box.closest('label')?.textContent?.trim() ?? '']),
  );

let on;
let off;
let second;
const kept = [];

await step('a league with no venue is told to add one first', async () => {
  on = await signedIn();
  await on.goto(scheduleAt);
  const none = on.locator('[data-generate] [data-generate-no-place]');
  note('no venue: the panel says to add one', (await none.count()) === 1);
  note(
    'no venue: it links to Venues',
    (await none.locator('a').getAttribute('href'))?.endsWith('/admin/schedule/venues') === true,
  );
  note('no venue: no form', (await on.locator('[data-generate-form]').count()) === 0);
});

await step('a venue of two courts', async () => {
  await on.goto(`${origin}/${league}/admin/schedule/venues`);
  const add = on.locator('form[data-form="add-venue"]');
  await add.getByLabel('Name').fill('Lakeside Hall');
  await add.getByRole('button', { name: 'Add the venue' }).click();
  const hall = on.locator('section[data-venue="Lakeside Hall"]');
  await hall.waitFor();
  for (const court of ['Court 1', 'Court 2']) {
    const form = hall.locator('form[data-form="add-court"]');
    await form.getByLabel('Court name').fill(court);
    await form.getByRole('button', { name: 'Add the court' }).click();
    await hall.locator(`[data-court="${court}"]`).waitFor();
  }
});

await step('twelve teams', async () => {
  for (const name of teamNames) {
    await on.goto(`${origin}/${league}/admin/teams`);
    await on.locator('input[name=name]').fill(name);
    await on.getByRole('button', { name: 'Add team' }).click();
    await on
      .getByRole('status')
      .filter({ hasText: `Saved: ${name} was added to the season.` })
      .waitFor({ timeout: 15_000 });
  }
});

await step('scripts off: the form posts and the waiting page offers "Check again"', async () => {
  off = await signedIn({ javaScriptEnabled: false });
  await off.goto(scheduleAt);
  const form = off.locator('[data-generate-form] form');
  note('the form starts open on a season with no rounds', await form.isVisible());
  await form.locator('#generate-first-date').fill('2027-01-03');
  await form.locator('#generate-last-date').fill('2027-06-27');
  await form.locator('input[name=playingDay][value="0"]').check();
  await form.locator('#generate-times').fill('18:00, 19:00, 20:00');
  note('both courts start ticked', (await form.locator('input[name=court]:checked').count()) === 2);
  await form.locator('input[name=timesEachPair]').fill('2');
  await form.locator('#generate-skip-dates').fill(skipDate);
  await form.locator('[data-team-requests] summary').click();
  await form.getByLabel(`${teamNames[0]}: dates it cannot play`).fill(askedOff);
  await Promise.all([off.waitForEvent('load'), form.locator('[data-generate-submit]').click()]);
  const waiting = off.locator('[data-generation="waiting"]');
  note('scripts off: the waiting state shows after the post', (await waiting.count()) === 1);
  const again = waiting.getByRole('link', { name: 'Check again' });
  note('scripts off: the waiting page offers "Check again"', (await again.count()) === 1);
  // The stand-in worker generates moments later: "Check again" until it is done (30 s).
  const until = Date.now() + 30_000;
  while ((await off.locator('[data-generation="done"]').count()) === 0) {
    if (Date.now() > until) throw new Error('the schedule was not generated within 30 seconds');
    await off.waitForTimeout(1000);
    await Promise.all([
      off.waitForEvent('load'),
      off.locator('[data-generation] a', { hasText: 'Check again' }).first().click(),
    ]);
  }
  const games = await off.locator('section[data-round] li[data-game]').count();
  note('132 games: each pair meets twice', games === 132, `${games} games`);
  const lines = (await lockLines(off)).map(([, line]) => line);
  note('every generated game can be kept', lines.length === 132, `${lines.length}`);
  note('no game on the date to skip', !lines.some((line) => line.includes(dayText(skipDate))));
  note(
    `${teamNames[0]} has no game on the date it asked off`,
    !lines.some((line) => line.includes(teamNames[0]) && line.includes(dayText(askedOff))),
  );
  note(
    'the report has a row for each of the twelve teams',
    (await off.locator('[data-fairness-report] tr[data-report-team]').count()) === 12,
  );
  note('scripts off: nothing scrolls sideways at 390', !(await sideways(off)));
});

await step('scripts on: three games kept, "Generate again"', async () => {
  // A second tab opened before generating again, to send its form after the draft changed.
  second = await signedIn();
  await second.goto(scheduleAt);
  await on.goto(scheduleAt);
  const form = on.locator('[data-generate-form]');
  await form.locator('summary').first().click();
  const locks = form.locator('[data-locks]');
  await locks.locator('summary').first().click();
  const rounds = locks.locator('details[data-locks-round]');
  const roundCount = await rounds.count();
  note(
    'the games to keep are folded round by round',
    roundCount >= 22 && roundCount < 132,
    `${roundCount} rounds`,
  );
  note(
    'every round starts folded',
    (await locks.locator('details[data-locks-round][open]').count()) === 0,
  );
  const before = await lockLines(on);
  for (const n of [0, 7, 15]) {
    const round = rounds.nth(n);
    await round.locator('summary').click();
    const box = round.locator('input[data-lock]').first();
    await box.check();
    const id = await box.getAttribute('value');
    kept.push([id, before.find(([gameId]) => gameId === id)?.[1]]);
  }
  note('the list stays inside the screen at 390', !(await sideways(on)));
  const arrangement = await on.locator('input[name=arrangement]').inputValue();
  await form.locator('[data-generate-submit]').click();
  await on.waitForFunction(
    (was) =>
      document.querySelector('input[name=arrangement]')?.value !== was &&
      document.querySelector('[data-generation="done"]') !== null,
    arrangement,
    { timeout: 45_000 },
  );
  const after = await lockLines(on);
  for (const [id, line] of kept) {
    note(
      `kept game ${id} is exactly where it was`,
      after.some(([gameId, text]) => gameId === id && text === line),
      line,
    );
  }
  const keptIds = new Set(kept.map(([id]) => id));
  const othersBefore = before.filter(([id]) => !keptIds.has(id)).map(([, l]) => l);
  const othersAfter = after.filter(([id]) => !keptIds.has(id)).map(([, l]) => l);
  note('still 132 games', after.length === 132, `${after.length}`);
  note('the rest moved', othersAfter.filter((line) => !othersBefore.includes(line)).length > 0);
  note(
    'the three stay ticked for the next time',
    (await on.locator('input[data-lock]:checked').count()) === 3,
  );
  const report = on.locator('[data-fairness-report]');
  await report.locator('summary').click();
  note(
    'scripts on: the report shows twelve teams',
    (await report.locator('tr[data-report-team]').count()) === 12,
  );
  note('the report stays inside the screen at 390', !(await sideways(on)));
});

await step('a refused request keeps what was typed', async () => {
  const form = second.locator('[data-generate-form]');
  await form.locator('summary').first().click();
  await form.locator('#generate-times').fill('07:00, 08:00');
  await form.locator('#generate-skip-dates').fill('2027-02-14');
  await form.locator('[data-generate-submit]').click();
  await second
    .locator('#generate-times')
    .and(second.locator('[value="07:00, 08:00"]'))
    .waitFor({ timeout: 15_000 });
  note('refused: the times typed are kept', true);
  note(
    'refused: the dates to skip typed are kept',
    (await second.locator('#generate-skip-dates').inputValue()) === '2027-02-14',
  );
  note(
    'refused: nothing new was asked for',
    (await second.locator('[data-generation="done"]').count()) === 1,
  );
});

await step('a generated schedule is adjusted by hand and published', async () => {
  // Scripts off: plain forms. The public page shows no game before "Publish this schedule".
  const publicPage = await signedIn({ javaScriptEnabled: false });
  await publicPage.goto(`${origin}/${league}/schedule`);
  const before = await publicPage.locator('main').innerText();
  note(
    'before publishing, the public schedule shows no generated team',
    !before.includes('Beeches'),
  );
  await off.goto(scheduleAt);
  // axe runs in a page with scripts on (its engine is a script): the same address, read by
  // a second browser window, so the plain-forms window above is left alone.
  const looking = await signedIn();
  const accessible = async (label) => {
    await looking.goto(scheduleAt);
    await looking.locator('section[data-round]').first().waitFor();
    const problems = [...(await accessibilityProblems(looking)), ...(await axeProblems(looking))];
    note(`accessibility: ${label}`, problems.length === 0, problems.join('; '));
  };
  await accessible('the generated schedule, report and keep list');
  const game = off.locator('section[data-round] li[data-game]').first();
  const id = await game.getAttribute('data-game');
  await game.locator('summary', { hasText: 'Edit this game' }).click();
  const line = off.locator(`li[data-game="${id}"]`);
  const time = line.locator('form').first().locator('input[name=time]');
  note('the generated game has its own time box', (await time.count()) === 1);
  await time.fill('21:30');
  await Promise.all([
    off.waitForEvent('load'),
    line.locator('form').first().getByRole('button', { name: 'Save' }).click(),
  ]);
  note(
    'the adjusted time is kept in the draft',
    (await off.locator(`li[data-game="${id}"] input[name=time]`).first().inputValue()) === '21:30',
  );
  await accessible('the generated schedule after an adjustment');
  await Promise.all([
    off.waitForEvent('load'),
    off.locator('button', { hasText: 'Publish this schedule' }).click(),
  ]);
  note(
    'the page says the schedule is published',
    (await off.locator('[data-notice=done]', { hasText: 'The schedule is published' }).count()) ===
      1,
  );
  await publicPage.goto(`${origin}/${league}/schedule`);
  const after = await publicPage.locator('main').innerText();
  note(
    'after publishing, the public schedule shows the generated games',
    after.includes('Beeches'),
  );
  await looking.goto(`${origin}/${league}/schedule`);
  const problems = [...(await accessibilityProblems(looking)), ...(await axeProblems(looking))];
  note('accessibility: the published schedule', problems.length === 0, problems.join('; '));
});

await browser?.close();
server?.child.kill();
if (failures.length > 0) {
  console.error(`schedule-generate: ${failures.length} failed of ${checked.length} checks`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`schedule-generate: ${checked.length} checks passed`);
