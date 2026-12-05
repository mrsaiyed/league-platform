// Step 2.131 part 3: a player's page, `/{league}/players/{player}`, in a real browser on the
// made-up database (APP_ENV=test, LOCAL_DATA=made-up-database: every migration and the two
// seed leagues in memory). Nothing leaves this computer; every league and person is made up.
// Builds the app first unless given --no-build.
//
// - Lakeside, an adult league that holds a child, starts with player pages on (A-15 as the
//   2.111 audit changed it): a visitor follows a tracked player's name from the statistics
//   page to their page, which names them with their team and number, gives a line for each
//   of their two final games, each with its day and linking its game, and asks not to be
//   indexed in its head.
//   The team page links the same name to the same address.
// - Maple Street, a youth league, starts with them off: its names link nowhere. Its owner
//   switches them on in the settings, and then its player's page, too, asks not to be
//   indexed: tested here, not assumed from the layout (T4 line 94).
// - Lakeside's owner makes the Otters' numbers staff only: their player's address, kept from
//   before, is "Page not found" (404) to a visitor, whose statistics page no longer links the
//   name, and the Otters' coach is shown the page.
// - Lakeside's owner switches player pages off: the tracked player's address is "Page not
//   found" (404) and the statistics and team pages link no name.
import {
  accessibilityProblems,
  answerNameScreen,
  answered,
  buildNext,
  freePort,
  launch,
  settingAnswer,
  startNext,
  waitFor,
  whatWentWrong,
  openTeamPart,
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

const chosenPassword = 'a made-up chosen password';
const playerPages = 'section[data-setting="site.playerPages"]';
/** A player's page address: the league, then `players`, then 22 characters (T-759). */
const playerAddress = (league) => new RegExp(`^/${league}/players/[A-Za-z0-9_-]{22}$`);
/** The seed's player names and team (seed-data.ts, seed-season-under-way.ts). */
const tracked = { name: 'Morgan Example', team: 'Lakeside Herons', number: '4' };
const otter = { name: 'Quinn S.', team: 'Lakeside Otters' };
const youth = { name: 'Jordan I.' };

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

/** The code in the newest kept email to `address`, read on the kept emails' page. */
async function codeOnThePage(page, origin, address) {
  await page.goto(`${origin}/signin/kept-emails`);
  const email = page.locator(`li[data-kept-email="${address}"]`).first();
  await email.waitFor();
  return (await email.locator('code[data-code]').innerText()).trim();
}

/** Signs a seed address up through the screens, by its code on the kept emails' page. */
async function signUp(page, origin, address) {
  await page.goto(`${origin}/signup`);
  await page.getByLabel('Email').fill(address);
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/signup/code'),
    page.getByRole('button', { name: 'Email me a code' }).click(),
  ]);
  let code = '';
  for (let tries = 0; tries < 10 && !/^\d{6}$/.test(code); tries += 1) {
    try {
      code = await codeOnThePage(page, origin, address);
    } catch {
      code = '';
    }
  }
  if (!/^\d{6}$/.test(code)) throw new Error(`no 6-digit code for ${address}`);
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
  await answerNameScreen(page, 'Made-up', 'Signer');
}

/** The links to player pages on a page, by the name they show. */
async function playerLinks(page, league) {
  const links = await page.locator(`main a[href*="/${league}/players/"]`).all();
  return Promise.all(
    links.map(async (link) => ({
      name: (await link.innerText()).trim(),
      href: (await link.getAttribute('href')) ?? '',
    })),
  );
}

/** The robots mark in the page's head, or null. */
const robotsOf = (page) =>
  page.evaluate(
    () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content') ?? null,
  );
/** The league's own "do not index": no index, no follow, no copy kept, no picture indexed. */
const keepsOut = (content) =>
  content !== null &&
  ['noindex', 'nofollow', 'noarchive', 'noimageindex'].every((word) => content.includes(word));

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
if (server !== null) {
  await step('starting the server on the made-up database and the browser', async () => {
    await waitFor(`${origin}/`, server, [{ address: '/lakeside' }]);
    browser = await launch();
  });
}

if (browser !== null) {
  const screen = { width: 390, height: 844 };
  const signedInAs = async (address) => {
    const context = await browser.newContext({ viewport: screen });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await signUp(page, origin, address);
    return { context, page };
  };
  const visitor = await browser.newContext({ viewport: screen });
  const visiting = await visitor.newPage();
  visiting.setDefaultTimeout(60_000);
  const notFound = async (where, label, path) => {
    const answer = await where.goto(`${origin}${path}`);
    note(`${label}: "Page not found" (404)`, answer?.status() === 404, String(answer?.status()));
    const text = await where.locator('body').innerText();
    note(`${label}: no player's name`, !text.includes(tracked.name) && !text.includes(otter.name));
  };
  let trackedPath = '';
  let otterPath = '';

  await step("a visitor follows a tracked player's name to their page", async () => {
    await visiting.goto(`${origin}/lakeside/stats`);
    const links = await playerLinks(visiting, 'lakeside');
    const morgan = links.find((link) => link.name === tracked.name);
    const quinn = links.find((link) => link.name === otter.name);
    note(
      'the statistics page links the tracked player',
      morgan !== undefined,
      JSON.stringify(links),
    );
    note(
      'under the starting setting the statistics page does not link the child Quinn (S-199)',
      quinn === undefined && links.length > 0,
      JSON.stringify(links),
    );
    trackedPath = morgan?.href ?? '';
    note(
      'the address is the league, players and a sealed id',
      playerAddress('lakeside').test(trackedPath),
      trackedPath,
    );
    const answer = await visiting.goto(`${origin}${trackedPath}`);
    note("the player's page answers (200)", answer?.status() === 200, String(answer?.status()));
    const main = visiting.locator('main').first();
    note(
      'it is headed with the name',
      (await main.getByRole('heading', { level: 1, name: tracked.name }).count()) === 1,
    );
    const text = await main.innerText();
    note(
      'it names the team and number',
      text.includes(`${tracked.team}, number ${tracked.number}`),
      text,
    );
    const games = await main.locator('a[href*="/lakeside/games/"]').count();
    note(
      'a line for each of the two final games, each linking its game',
      games === 2,
      String(games),
    );
    const days = (await main.locator('td, th').allInnerTexts()).filter((cell) =>
      /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(cell.trim()),
    );
    note("each game's line gives its day", days.length === 2, JSON.stringify(days));
    note(
      'it shows season totals and the career',
      text.includes('Season totals') && text.includes('Career in this league'),
    );
    note(
      'it shows no database id of the person',
      !/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/.test(trackedPath),
    );
    const robots = await robotsOf(visiting);
    note(
      'Lakeside holds a child: the page asks not to be indexed',
      keepsOut(robots),
      String(robots),
    );
    const problems = await accessibilityProblems(visiting);
    note("accessibility: a player's page", problems.length === 0, problems.join('; '));
    await visiting.goto(`${origin}/lakeside/teams/herons`);
    const onTeam = (await playerLinks(visiting, 'lakeside')).find(
      (link) => link.name === tracked.name,
    );
    note(
      'the team page links the same address',
      onTeam?.href === trackedPath,
      String(onTeam?.href),
    );
  });

  await step("a youth league's names link nowhere until its owner switches pages on", async () => {
    for (const path of ['/maple-street/stats', '/maple-street/teams/comets']) {
      await visiting.goto(`${origin}${path}`);
      const links = await playerLinks(visiting, 'maple-street');
      note(
        `Maple Street starts off: ${path} links no name`,
        links.length === 0,
        JSON.stringify(links),
      );
    }
    const owner = await signedInAs('owner@maple.example.test');
    await owner.page.goto(
      `${origin}/maple-street/admin/settings?section=features&setting=player-pages`,
    );
    const youthNow = await owner.page.locator(playerPages).innerText();
    note(
      'the switch says it is off now, as a youth league starts',
      youthNow.includes('Now: off, the starting setting for a youth league.'),
      youthNow.slice(0, 300),
    );
    await owner.page.locator(`${playerPages} input[type=radio][value="on"]`).check();
    const saved = await settingAnswer(
      owner.page,
      playerPages,
      owner.page.locator(`${playerPages} button[type=submit]`).first(),
    );
    note("Maple Street's owner switches player pages on", saved.saved, saved.text);
    await owner.context.close();
    await visiting.goto(`${origin}/maple-street/stats`);
    const jordan = (await playerLinks(visiting, 'maple-street')).find(
      (link) => link.name === youth.name,
    );
    note('Maple Street now links its player', jordan !== undefined);
    const answer = await visiting.goto(`${origin}${jordan?.href ?? '/maple-street/players/x'}`);
    note(
      "Maple Street's player page answers (200)",
      answer?.status() === 200,
      String(answer?.status()),
    );
    const robots = await robotsOf(visiting);
    note("a youth league's player page asks not to be indexed", keepsOut(robots), String(robots));
  });

  let lakesideOwner = null;
  /** The owner sets "Player pages" to `value` on the league's settings page. */
  const setPages = async (owner, value, label) => {
    await owner.page.goto(
      `${origin}/lakeside/admin/settings?section=features&setting=player-pages`,
    );
    await owner.page.locator(`${playerPages} input[type=radio][value="${value}"]`).check();
    const saved = await settingAnswer(
      owner.page,
      playerPages,
      owner.page.locator(`${playerPages} button[type=submit]`).first(),
    );
    note(label, saved.saved, saved.text);
  };

  await step('a child has a page only once the owner switches pages on (S-199)', async () => {
    // Kept open for the next step: an address signs up once, and the screens greet it then.
    lakesideOwner = await signedInAs('owner@lakeside.example.test');
    const owner = lakesideOwner;
    await owner.page.goto(
      `${origin}/lakeside/admin/settings?section=features&setting=player-pages`,
    );
    const adultNow = await owner.page.locator(playerPages).innerText();
    note(
      'the switch says it is on for adults only, as an adult league starts',
      adultNow.includes(
        'Now: on for adults only, the starting setting for an adult league. A player shown as a child has no page and no link until you choose On.',
      ),
      adultNow.slice(0, 400),
    );
    await setPages(owner, 'on', "Lakeside's owner switches player pages on");
    await visiting.goto(`${origin}/lakeside/stats`);
    const quinn = (await playerLinks(visiting, 'lakeside')).find((l) => l.name === otter.name);
    note('with pages on, the statistics page links the child Quinn', quinn !== undefined);
    otterPath = quinn?.href ?? '';
    const answer = await visiting.goto(`${origin}${otterPath}`);
    note(
      "with pages on, Quinn's page answers (200)",
      answer?.status() === 200,
      String(answer?.status()),
    );
    await setPages(owner, 'byAudience', "Lakeside's owner goes back to the starting setting");
    await notFound(visiting, "under the starting setting, a visitor at Quinn's address", otterPath);
    await visiting.goto(`${origin}/lakeside/teams/otters`);
    const links = await playerLinks(visiting, 'lakeside');
    note(
      'the Otters team page still shows Quinn',
      (await visiting.locator('main').innerText()).includes(otter.name),
    );
    note(
      'under the starting setting the team page does not link Quinn',
      !links.some((l) => l.name === otter.name),
      JSON.stringify(links),
    );
    await setPages(owner, 'on', "Lakeside's owner switches player pages on again");
  });

  await step(
    "a staff-only team's player is not found to a visitor, and shown to its coach",
    async () => {
      const owner = lakesideOwner ?? (await signedInAs('owner@lakeside.example.test'));
      await owner.page.goto(`${origin}/lakeside/admin/teams`);
      await Promise.all([
        owner.page.waitForURL((url) => /\/admin\/teams\/[0-9a-f-]{36}$/.test(url.pathname)),
        owner.page.locator('a.staff-row-link', { hasText: otter.team }).click(),
      ]);
      await openTeamPart(owner.page, 'numbers');
      const stats = owner.page.locator('form[data-form=team-stats]');
      await stats.locator('select[name=statsVisibility]').selectOption('staff');
      await stats.getByRole('button', { name: 'Save who sees the statistics' }).click();
      await answered(owner.page, /Saved/, 15_000);
      await owner.page.reload();
      note(
        "the Otters' numbers are staff only",
        (await stats.locator('select[name=statsVisibility]').inputValue()) === 'staff',
      );
      await notFound(visiting, "a visitor, at the Otters player's address", otterPath);
      await visiting.goto(`${origin}/lakeside/stats`);
      const links = await playerLinks(visiting, 'lakeside');
      note(
        'the statistics page no longer links the Otters player',
        !links.some((l) => l.name === otter.name),
        JSON.stringify(links),
      );
      note(
        'it still links the tracked player',
        links.some((l) => l.href === trackedPath),
      );
      const coach = await signedInAs('otters-coach@lakeside.example.test');
      // Since step 2.176 part 3 (T-997) the address answers the public's "not found" to
      // everyone (the page names nobody); the coach's copy is drawn after it by the
      // staff-numbers read, so the heading is waited for, not counted at once.
      const shown = await coach.page.goto(`${origin}${otterPath}`);
      const raw = (await shown?.text()) ?? '';
      note(
        'the Otters player\'s address is the same "not found" for the coach, naming nobody',
        shown?.status() === 404 && !raw.includes(otter.name),
        String(shown?.status()),
      );
      const heading = coach.page.getByRole('heading', { level: 1, name: otter.name });
      const drawn = await heading.waitFor({ timeout: 15_000 }).then(
        () => true,
        () => false,
      );
      note("the Otters' coach is shown the page, headed with the player's name", drawn);
      note(
        'the coach is told it is not public',
        (await coach.page.getByText('Not public: shown to you as staff').count()) === 1,
      );
      await coach.context.close();
      await setPages(owner, 'off', "Lakeside's owner switches player pages off");
      await owner.context.close();
    },
  );

  await step('with player pages off, the page is not found and names link nowhere', async () => {
    await notFound(visiting, "a visitor, at the tracked player's address", trackedPath);
    for (const path of ['/lakeside/stats', '/lakeside/teams/herons']) {
      await visiting.goto(`${origin}${path}`);
      const links = await playerLinks(visiting, 'lakeside');
      note(`pages off: ${path} links no name`, links.length === 0, JSON.stringify(links));
      note(
        `pages off: ${path} still shows the player`,
        (await visiting.locator('main').innerText()).includes(tracked.name),
      );
    }
  });
  await visitor.close();
  await browser.close();
}
if (server !== null) server.child.kill();

console.log(`player-page-test: ${checked.length} checks`);
if (failures.length > 0) {
  console.error(`player-page-test: ${failures.length} failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('player-page-test: passed');
