// Step 2.114 (T-527): "Erase this person" in a real browser. Nothing leaves this computer;
// every league, team and person is made up. Builds the app first unless given --no-build
// (npm run test:web:browser builds it once in web-exit-test.mjs, then runs this with
// --no-build). Two servers: the made-up DATABASE (APP_ENV=test,
// LOCAL_DATA=made-up-database: every migration and the seed leagues, each season under
// way), where the owner signs in through the screens and so has typed the password within
// the hour (T-70; the stand-in's made-up sessions typed it weeks ago and are always asked
// again); and the made-up stand-in, whose draft league has a registrar.
//
// The owner of the adult seed league (lakeside) opens Morgan Example's record (a made-up
// adult on a roster, with a line in the seed's box score), opens the second step,
// chooses why, ticks that it cannot be undone and erases. The record turns into "Erased
// person" without the page being loaded again. A visitor then finds no "Morgan Example" on the
// team's page, the box score or the statistics, and every number on those pages is the
// one it was before but their own jersey number, which goes with the name (S-398, step
// 2.346): the line stays, nameless, so the roster, the box score and the totals still add up. In the draft league a registrar opens a person's record and finds
// no erase button, where an admin of that league does.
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

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

let browser;
const servers = [];
const database = `http://localhost:${await freePort()}`;
const standIn = `http://localhost:${await freePort()}`;
const who = 'Morgan Example';
/** Every number a page's main part shows, sorted. */
const numbersOf = (text) => [...(text.match(/\d+/g) ?? [])].sort();
/**
 * The numbers a page should show once `name` is erased (S-398): every number it showed
 * before, but `jersey` taken once out of each line that named them, where it stood.
 */
const numbersWithout = (text, name, jersey) =>
  numbersOf(
    text
      .split('\n')
      .map((line) =>
        line.includes(name) ? line.replace(new RegExp(`(^|\\D)${jersey}(?!\\d)`), '$1') : line,
      )
      .join('\n'),
  );

if (built) {
  servers.push(
    startNext(['start', '--port', new URL(database).port], {
      APP_ENV: 'test',
      PUBLIC_BASE_URL: database,
      LOCAL_DATA: 'made-up-database',
    }),
    startNext(['start', '--port', new URL(standIn).port], {
      APP_ENV: 'test',
      PUBLIC_BASE_URL: standIn,
    }),
  );
  await step('starting the two servers and the browser', async () => {
    await waitFor(`${database}/`, servers[0], [{ address: '/lakeside' }]);
    await waitFor(`${standIn}/`, servers[1]);
    browser = await launch();
  });
}

/** A browser signed in as `address` on the made-up database, through the screens. */
async function signedInOnTheDatabase(address) {
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${database}/signup`);
  await page.getByLabel('Email').fill(address);
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/signup/code'),
    page.getByRole('button', { name: 'Email me a code' }).click(),
  ]);
  await page.goto(`${database}/signin/kept-emails`);
  const email = page.locator(`li[data-kept-email="${address}"]`).first();
  const code = (await email.locator('code[data-code]').innerText()).trim();
  await page.goto(`${database}/signup/code`);
  await page.getByLabel('Code').fill(code);
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/signup/password'),
    page.getByRole('button', { name: 'Continue' }).click(),
  ]);
  await page.getByLabel('Password').fill('a made-up eraser password');
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/signup/password'),
    page.getByRole('button', { name: 'Save and sign in' }).click(),
  ]);
  await answerNameScreen(page, 'Made-up', 'Eraser');
  return page;
}

if (browser) {
  const visitor = await (await browser.newContext()).newPage();
  visitor.setDefaultTimeout(60_000);
  const seen = async (address) => {
    const answer = await visitor.goto(`${database}${address}`);
    note(`${address} answers 200`, answer?.status() === 200, String(answer?.status()));
    return visitor.locator('main').innerText();
  };
  const pages = [];
  const before = new Map();
  // Their jersey number, read from their own roster line on the team's page (the seed's
  // made-up roster), not from a place in a list.
  let jersey = '';

  await step('the owner erases them from their record', async () => {
    const owner = await signedInOnTheDatabase('owner@lakeside.example.test');
    await owner.goto(`${database}/lakeside/admin/people?q=example`);
    await Promise.all([
      owner.waitForURL(/\/admin\/people\/[0-9a-f-]{36}/),
      owner.locator('main').getByRole('link', { name: who, exact: true }).click(),
    ]);
    const record = owner.url();
    // Their team's public page, from their record, and the box scores it links.
    const team = new URL(
      (await owner.getByRole('link', { name: 'Its public page' }).first().getAttribute('href')) ??
        '',
      database,
    ).pathname;
    pages.push(team, '/lakeside/stats');
    await visitor.goto(`${database}${team}`);
    const ownRow = visitor.locator('main tr').filter({ hasText: who });
    jersey = ((await ownRow.first().locator('td').first().innerText()) ?? '').trim();
    note('before: their roster line has a jersey number', /^\d{1,3}$/.test(jersey), jersey);
    const games = await visitor
      .locator('main a[href*="/lakeside/games/"]')
      .evaluateAll((links) => links.map((a) => new URL(a.href).pathname));
    for (const game of [...new Set(games)]) {
      if ((await seen(game)).includes(who)) pages.push(game);
    }
    note('before: a box score has their line', pages.length >= 3, pages.join(' '));
    for (const address of pages) {
      const text = await seen(address);
      before.set(address, text);
      note(`before: ${address} names them`, text.includes(who));
    }

    // A second tab with the same record and its erase form open beforehand (T-550).
    const secondTab = await owner.context().newPage();
    secondTab.setDefaultTimeout(60_000);
    await secondTab.goto(record);
    await secondTab.locator('[data-erase-open]').click();
    const secondForm = secondTab.locator('[data-erase-form]');
    await secondForm.locator('select[name=reason]').selectOption({ index: 1 });
    await secondForm.locator('input[name=confirm]').check();

    await owner.evaluate(() => {
      window.__notLoadedAgain = true;
    });
    await owner.locator('[data-erase-open]').click();
    const form = owner.locator('[data-erase-form]');
    note(
      'the second step says it cannot be undone',
      (await form.locator('[data-cannot-undo]').count()) === 1,
    );
    await form.locator('select[name=reason]').selectOption({ index: 1 });
    await form.locator('input[name=confirm]').check();
    // A double click on "Erase for good" (T-550): it erases once.
    await form.getByRole('button', { name: 'Erase for good' }).dblclick();
    try {
      await owner
        .locator('main h1', { hasText: 'Erased person' })
        .waitFor({ state: 'visible', timeout: 15_000 });
    } catch (error) {
      const said = (await owner.locator('main').innerText()).slice(0, 400);
      throw new Error(`${whatWentWrong(error)}; at ${owner.url()} the page said: ${said}`);
    }
    note(
      'the record now says "Erased person", and no name',
      !(await owner.locator('main').innerText()).includes('Morgan'),
    );
    note(
      'the page was not loaded again',
      (await owner.evaluate(() => window.__notLoadedAgain === true)) &&
        owner.url().split('#')[0] === record.split('#')[0],
      owner.url(),
    );
    note('the erase button is gone', (await owner.locator('[data-erase-open]').count()) === 0);
    const problems = await accessibilityProblems(owner);
    note('the erased record passes the checks', problems.length === 0, problems.join('; '));

    // The second tab's erase, sent after: a friendly "already erased", nothing logged again.
    await secondForm.getByRole('button', { name: 'Erase for good' }).click();
    const alert = secondForm.locator('[role=alert]', { hasText: 'Already erased.' });
    await alert.waitFor({ state: 'visible', timeout: 15_000 });
    note('the second tab says it was already erased', (await alert.count()) === 1);
    await secondTab.close();

    await owner.goto(`${database}/lakeside/admin/settings/activity`);
    const log = await owner.locator('main').innerText();
    const erasures = log.split("Erased a person's record").length - 1;
    note('the activity log lists the erasure once', erasures === 1, `${erasures} times`);
    note(
      'the activity log gives the reason in words',
      log.includes('Why: the person asked') && !log.includes('personAsked'),
      log.slice(0, 600),
    );
  });

  await step('after: nameless, and everything still adds up', async () => {
    for (const address of pages) {
      const text = await seen(address);
      note(`after: ${address} holds no "Morgan"`, !text.includes('Morgan'));
      const kept = before.get(address) ?? '';
      const was = numbersWithout(kept, who, jersey);
      const now = numbersOf(text);
      note(
        `after: ${address} shows every number it did but their jersey, their line kept nameless`,
        was.length > 0 && JSON.stringify(now) === JSON.stringify(was),
        `before ${numbersOf(kept).join(',')} expected ${was.join(',')} after ${now.join(',')}`,
      );
      // Their own number is gone from each line that named them with it (S-398): a box
      // score row, a play; the count of that number falls by exactly as many.
      const token = new RegExp(`(^|\\D)${jersey}(?!\\d)`);
      const stood = kept.split('\n').filter((line) => line.includes(who) && token.test(line));
      if (stood.length > 0) {
        const times = (words) => numbersOf(words).filter((n) => n === jersey).length;
        note(
          `after: ${address} shows their jersey ${jersey} ${stood.length} time(s) fewer`,
          times(text) === times(kept) - stood.length,
          `before ${times(kept)} after ${times(text)}`,
        );
      }
    }
  });

  await step('a registrar never sees the erase button', async () => {
    const as = async (token) => {
      const context = await browser.newContext();
      await context.addCookies([{ name: 'srl_session', value: token, url: standIn }]);
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      return page;
    };
    const registrar = await as('local-registrar-token');
    await registrar.goto(`${standIn}/quiet-pines/admin/people`);
    const first = registrar.locator('main .staff-rows a[href*="/admin/people/"]').first();
    await Promise.all([registrar.waitForURL(/\/admin\/people\/[0-9a-f-]{36}/), first.click()]);
    const record = registrar.url().split('#')[0];
    note(
      'the registrar sees the record but no erase button',
      (await registrar.locator('main h1').count()) === 1 &&
        (await registrar.locator('[data-erase-open]').count()) === 0 &&
        !(await registrar.content()).includes('Erase this person'),
    );
    const admin = await as('local-admin-token');
    await admin.goto(record);
    note(
      "the league's admin sees it on the same record",
      (await admin.locator('[data-erase-open]').count()) === 1,
    );
  });
}

await browser?.close();
for (const server of servers) server.child.kill();

if (failures.length > 0) {
  console.error(`Erase a person browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Erase a person browser check passed: ${checked.length} checks in a real browser.`);
