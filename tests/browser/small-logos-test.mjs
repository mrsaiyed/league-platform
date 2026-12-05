// Step 2.274 part 2b: a team's small logo and the league's logo, in a real browser, on the
// made-up database (APP_ENV=test, LOCAL_DATA=made-up-database; the made-up stand-in keeps
// no logo). Nothing leaves this computer; every league, team and person is made up.
// Builds the app first unless given --no-build.
//
// The seed league's owner, signed in by the code on the kept emails' page, with scripts:
// chooses a made-up PNG for Lakeside Foxes on the team's page (Admin -> Teams), sees it
// ready, saves it, and the team's public page, a game card on the home page and on the
// schedule, and the game's scoreboard show it from the league's own address (a PNG); the
// same logo id under another league's address is "not found". The league's logo is saved
// in League settings and shows in the site header and the staff header, then is removed.
// The team's logo is removed and its initials are back on its page and cards. Without
// scripts: an SVG chosen as the logo is refused in plain words and nothing is kept; a good
// PNG then chosen on the same refused form is saved, not given the old refusal; a file
// over 2 MB gets the plain "That file is too large" page (413), not Next.js's error page.
import { deflateSync } from 'node:zlib';
import {
  answered,
  accessibilityProblems,
  answerNameScreen,
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
  openTeamPart,
} from './web-browser-kit.mjs';
import { printsValue } from './printed-value.mjs';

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

const seedOwner = 'owner@lakeside.example.test';
const chosenPassword = 'a made-up chosen password';
const teamName = 'Lakeside Foxes';
const logoAddress = /^\/lakeside\/logos\/[0-9a-f-]{36}$/;
const notPng =
  'Only a PNG picture can be kept as a logo. With scripts off in this browser only a PNG can be sent: turn them on to use a JPEG or SVG picture, or choose a PNG.';

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

/** A PNG of `side` pixels square in one made-up color. */
function logoPng(side) {
  const crc = (bytes) => {
    let c = ~0;
    for (const byte of bytes) {
      c ^= byte;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side, 0);
  head.writeUInt32BE(side, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.from([0, ...Array.from({ length: side }, () => [0x1a, 0x6b, 0x3c]).flat()]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: side }, () => row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
);

async function accessible(page, label) {
  const problems = await accessibilityProblems(page);
  note(`accessibility: ${label}`, problems.length === 0, problems.join('; '));
}

/** The code in the newest kept email to `address`, read on the kept emails' page. */
async function codeOnThePage(page, origin, address) {
  await page.goto(`${origin}/signin/kept-emails`);
  const email = page.locator(`li[data-kept-email="${address}"]`).first();
  await email.waitFor();
  return (await email.locator('code[data-code]').innerText()).trim();
}

/** Signs `address` up through the screens, with its code read on the kept emails' page. */
async function signUpByTheKeptCode(page, origin, address) {
  await page.goto(`${origin}/signup`);
  await page.getByLabel('Email').fill(address);
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/signup/code'),
    page.getByRole('button', { name: 'Email me a code' }).click(),
  ]);
  let code = '';
  for (let tries = 0; tries < 10 && !/^\d{6}$/.test(code); tries += 1) {
    code = await codeOnThePage(page, origin, address).catch(() => '');
  }
  note(`a 6-digit code for ${address} is on the kept emails' page`, /^\d{6}$/.test(code), code);
  await page.goto(`${origin}/signup/code`);
  await page.getByLabel('Code').fill(code);
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/signup/password'),
    page.getByRole('button', { name: 'Continue' }).click(),
  ]);
  await page.getByLabel('Password').fill(chosenPassword);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/signup/password'),
    page.getByRole('button', { name: 'Save and sign in' }).click(),
  ]);
  // The one name screen a new account meets (step 2.128).
  await answerNameScreen(page, 'Made-up', 'Signer');
  return code;
}

/** The logo addresses drawn on the page now (an emblem's picture). */
const logosOn = (page) =>
  page
    .locator('img.ui-emblem-logo')
    .evaluateAll((all) => all.map((img) => img.getAttribute('src')));

/** Chooses `file` in the form named `form`, and, with scripts, waits for it to be ready. */
async function choose(page, form, file, scripts) {
  const box = page.locator(`form[data-form=${form}] input[type=file]`);
  await box.setInputFiles(file);
  if (scripts) await page.locator(`form[data-form=${form}] [data-logo-said=ready]`).waitFor();
}

const origin = `http://localhost:${await freePort()}`;
const server = built
  ? startNext(['start', '--port', new URL(origin).port], {
      APP_ENV: 'test',
      PUBLIC_BASE_URL: origin,
      LOG_LEVEL: 'debug',
      LOCAL_DATA: 'made-up-database',
    })
  : null;
let browser = null;
let code = '';
if (server !== null) {
  await step('starting the server on the made-up database and the browser', async () => {
    await waitFor(`${origin}/`, server, [{ address: '/lakeside' }]);
    browser = await launch();
  });
}

if (browser !== null) {
  const screen = { width: 390, height: 844 };
  const context = await browser.newContext({ viewport: screen });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  let teamPath = '';
  let kept = '';

  await step("the seed league's owner signs in by the code on the page", async () => {
    code = await signUpByTheKeptCode(page, origin, seedOwner);
  });

  await step("a PNG is chosen and saved as the team's logo, with scripts", async () => {
    await page.goto(`${origin}/lakeside/admin/teams`);
    await Promise.all([
      page.waitForURL(/\/lakeside\/admin\/teams\/[0-9a-f-]{36}$/),
      page.locator('a.staff-row-link').filter({ hasText: teamName }).click(),
    ]);
    // The logo is in the team's details (step 2.184).
    await openTeamPart(page, 'details');
    teamPath = `${new URL(page.url()).pathname}?part=details`;
    await choose(
      page,
      'team-logo',
      { name: 'foxes.png', mimeType: 'image/png', buffer: logoPng(300) },
      true,
    );
    note(
      'the chosen picture is shown before it is saved',
      (await page.locator('form[data-form=team-logo] [data-logo-preview=chosen]').count()) === 1,
    );
    await accessible(page, "the team's logo section");
    await page
      .locator('form[data-form=team-logo]')
      .getByRole('button', { name: 'Save logo' })
      .click();
    await answered(page, `Saved: the logo of ${teamName}.`, 30_000);
  });

  await step("the logo shows on the team's public page, the cards and the scoreboard", async () => {
    await page.goto(`${origin}/lakeside/teams/foxes`);
    const onTeam = await logosOn(page);
    kept = onTeam[0] ?? '';
    note(
      "the team's public page shows its logo from the league's address",
      logoAddress.test(kept),
      String(onTeam),
    );
    const file = await page.request.get(`${origin}${kept}`);
    const bytes = await file.body();
    note(
      'the logo is answered as a PNG of at most 256 pixels a side',
      file.status() === 200 &&
        file.headers()['content-type'] === 'image/png' &&
        bytes.subarray(1, 4).toString('latin1') === 'PNG' &&
        bytes.readUInt32BE(16) <= 256 &&
        bytes.readUInt32BE(20) <= 256,
      `${file.status()} ${file.headers()['content-type']}`,
    );
    note(
      "the logo's answer carries its own policy that allows nothing, not the page policy",
      file.headers()['content-security-policy'] ===
        "default-src 'none'; frame-ancestors 'none'; sandbox" &&
        file.headers()['x-content-type-options'] === 'nosniff',
      String(file.headers()['content-security-policy']),
    );
    for (const [where, path] of [
      ['the home page', '/lakeside'],
      ['the schedule', '/lakeside/schedule'],
    ]) {
      await page.goto(`${origin}${path}`);
      const cards = page.locator('.ui-card-grid img.ui-emblem-logo');
      note(
        `a game card on ${where} shows the logo`,
        (await cards.evaluateAll((all) => all.map((i) => i.getAttribute('src')))).includes(kept),
      );
    }
    // A game of this team: its card is the one that wears the logo.
    const game = page
      .locator('.ui-card-grid li')
      .filter({ has: page.locator(`img.ui-emblem-logo[src="${kept}"]`) })
      .locator('a[href*="/games/"]')
      .first();
    await Promise.all([page.waitForURL(/\/games\//), game.click()]);
    const onBoard = await page
      .locator(`.game-live img.ui-emblem-logo[src="${kept}"]`)
      .first()
      .waitFor({ timeout: 10_000 })
      .then(
        () => true,
        (error) => whatWentWrong(error),
      );
    note("the game's scoreboard shows the logo", onBoard === true, String(onBoard));
    const elsewhere = await page.request.get(
      `${origin}${kept.replace('/lakeside/', '/maple-street/')}`,
    );
    note(
      "the logo under another league's address is not found",
      elsewhere.status() === 404,
      String(elsewhere.status()),
    );
  });

  await step("the league's logo is saved in League settings and shown, then removed", async () => {
    // Its row in League's section opens its own page (step 2.267's layout, T-822).
    await page.goto(`${origin}/lakeside/admin/settings?section=league`);
    const before = await page.locator('[data-row=logo]').innerText();
    note('the League logo row says None', /League logo[\s\S]*None/.test(before), before);
    await page.locator('[data-row=logo] a').first().click();
    await page.waitForURL(/[?&]setting=logo/);
    await choose(
      page,
      'league-crest',
      { name: 'league.png', mimeType: 'image/png', buffer: logoPng(64) },
      true,
    );
    await page
      .locator('form[data-form=league-crest]')
      .getByRole('button', { name: 'Save logo' })
      .click();
    await answered(page, "Saved: the league's logo.", 30_000);
    const back = new URL(page.url());
    const row = page.locator('[data-row=logo]');
    const focused = await row.evaluate(
      (el) =>
        el.contains(document.activeElement) &&
        document.activeElement !== el &&
        (document.activeElement?.textContent ?? '').includes('Saved'),
    );
    note(
      'the save comes back to League with focus on the row\'s "Saved"',
      back.searchParams.get('section') === 'league' &&
        !back.searchParams.has('setting') &&
        focused &&
        /Set/.test(await row.innerText()),
      `${back.search} focused=${focused}`,
    );
    const staff = await page
      .locator('.staff-frame img.ui-emblem-logo, header img.ui-emblem-logo')
      .count();
    note("the staff header shows the league's logo", staff >= 1, String(staff));
    await page.goto(`${origin}/lakeside`);
    const header = await page
      .locator('header img.ui-emblem-logo')
      .evaluateAll((all) => all.map((i) => i.getAttribute('src')));
    note(
      "the site header shows the league's logo",
      header.some((src) => logoAddress.test(src ?? '') && src !== kept),
      String(header),
    );
    await page.goto(`${origin}/lakeside/admin/settings?section=league&setting=logo`);
    await page.locator('form[data-form=league-crest-remove] button').click();
    await answered(page, "Removed: the league's logo.", 30_000);
  });

  await step('without scripts an SVG is refused in plain words, and a large file too', async () => {
    const plain = await browser.newContext({
      viewport: screen,
      javaScriptEnabled: false,
      storageState: await context.storageState(),
    });
    const bare = await plain.newPage();
    bare.setDefaultTimeout(60_000);
    await bare.goto(`${origin}${teamPath}`);
    await choose(
      bare,
      'team-logo',
      { name: 'foxes.svg', mimeType: 'image/svg+xml', buffer: svg },
      false,
    );
    await Promise.all([
      bare.waitForEvent('load'),
      bare.locator('form[data-form=team-logo]').getByRole('button', { name: 'Save logo' }).click(),
    ]);
    note(
      'an SVG is refused in plain words',
      (await bare.locator('[role=alert]').filter({ hasText: notPng }).count()) >= 1,
      (await bare.locator('main').innerText()).slice(0, 300),
    );
    // The same refused form, its one-time token unchanged, with a good PNG chosen: saved,
    // not answered with the SVG's refusal again (review H1).
    await choose(
      bare,
      'team-logo',
      { name: 'foxes-again.png', mimeType: 'image/png', buffer: logoPng(48) },
      false,
    );
    await Promise.all([
      bare.waitForEvent('load'),
      bare.locator('form[data-form=team-logo]').getByRole('button', { name: 'Save logo' }).click(),
    ]);
    note(
      'a good PNG chosen after the refusal, on the same form, is saved',
      (await bare.getByText(`Saved: the logo of ${teamName}.`).count()) >= 1,
      (await bare.locator('main').innerText()).slice(0, 300),
    );
    await bare.goto(`${origin}/lakeside/teams/foxes`);
    const replaced = (await logosOn(bare))[0] ?? '';
    note('the good PNG is the logo kept now', logoAddress.test(replaced), replaced);
    kept = replaced;
    await bare.goto(`${origin}${teamPath}`);
    await choose(
      bare,
      'team-logo',
      { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.alloc(3 * 1024 * 1024, 7) },
      false,
    );
    const [answer] = await Promise.all([
      bare.waitForResponse((r) => r.request().method() === 'POST'),
      bare.locator('form[data-form=team-logo]').getByRole('button', { name: 'Save logo' }).click(),
    ]);
    await bare.locator('[data-form-too-large] h1').waitFor();
    note('a file over 2 MB is answered 413', answer.status() === 413, String(answer.status()));
    note(
      'a file over 2 MB is refused in plain words, with the way back',
      (await bare
        .getByText('That file is too large to send: a form here takes at most 2 MB.')
        .count()) === 1 &&
        (await bare.getByRole('link', { name: 'Back to the page' }).getAttribute('href')) ===
          teamPath,
    );
    await bare.goto(`${origin}/lakeside/teams/foxes`);
    note('the file over 2 MB did not replace the kept logo', (await logosOn(bare)).includes(kept));
    await plain.close();
  });

  await step("the team's logo is removed and its initials are back", async () => {
    await page.goto(`${origin}${teamPath}`);
    await page.locator('form[data-form=team-logo-remove] button').click();
    await answered(page, `Removed: the logo of ${teamName}.`, 30_000);
    for (const path of ['/lakeside/teams/foxes', '/lakeside']) {
      await page.goto(`${origin}${path}`);
      note(`no logo is drawn on ${path} once removed`, (await logosOn(page)).length === 0);
    }
    await page.goto(`${origin}/lakeside/teams/foxes`);
    // The drawn shield, with the team's letter in it, is back in the logo's place.
    const letter = await page.locator('svg.ui-emblem .ui-emblem-letter').first().textContent();
    note(
      'its shield and letter are drawn in its emblem again',
      /^[A-Z]$/.test((letter ?? '').trim()),
      String(letter),
    );
    const gone = await page.request.get(`${origin}${kept}`);
    note('the removed logo is not found', gone.status() === 404, String(gone.status()));
  });

  await context.close();
  await browser.close();
}

if (server !== null) {
  server.child.kill();
  note('the server printed no code', !printsValue(server.output(), code));
}

if (failures.length > 0) {
  console.error(`Small logos browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Small logos browser test passed (${checked.length} checks).`);
