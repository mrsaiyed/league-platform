// Step 2.299 part 3: an editor's League settings, in a real browser at 390 wide, on the
// made-up database with a made-up export brought in at start (LOCAL_SOURCE_EXPORT; every name
// invented, T-201). The transferred league's made-up editor, Practice Editor (`content.edit`
// without `league.settings`, T-921, T-935; granted by the made-up seed), scripts on and off:
// - League settings opens and lists only the Awards and Your site rows, and fits 390 wide;
// - an award renamed in League settings → Awards is saved and read back;
// - "Add a sponsor" in League settings → Your site is saved and the sponsor is listed;
// - (step 2.323) that sponsor is given a logo in its box: a file that is not a picture is
//   refused beside the box with the name typed kept (by the server without scripts, by the
//   page with them); a PNG is saved and the sponsors page and the home's sponsor block show
//   it beside the name from the league's own address (a PNG); a second PNG replaces it (a
//   new address); "Remove logo" takes it away; the home with the logo fits 390 wide;
// - none of the league's own settings is reachable by its address: each such page draws no
//   box, no choice and no form of its own (only the awards and sponsors panels may), and the
//   league's other pages under settings (admins, export, delete, the kind of league) are
//   refused (answered 400 or more); the League section's page lists only the two rows.
// Builds the app first unless given --no-build. Pictures go to `.local/` (never committed).
import fs from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import {
  answerNameScreen,
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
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
    failures.push(
      `${name}: ${String(error?.message ?? error)
        .split('\n')
        .slice(0, 4)
        .join(' | ')}`,
    );
  }
};

const phone = { width: 390, height: 844 };
const picture = (name) => `.local/2.299-${name}.png`;
const slug = 'practice-transfer';

// The made-up export, in the source's single-file shape (`{ tables: {...} }`): one current
// season with one week's award and one sponsor.
const D = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S1 = D(1);
const [T1, T2] = [D(11), D(12)];
const [P1, P2] = [D(31), D(32)];
const team = (id, franchise, name, order) => ({
  id,
  franchise_id: franchise,
  captain: null,
  season_id: S1,
  name,
  conference: 'North',
  sort_order: order,
});
const madeUpExport = {
  tables: {
    seasons: [{ id: S1, slug: 'fall2026', label: 'Fall 2026', is_current: true, created_at: 'x' }],
    people: [P1, P2].map((id) => ({ id: `person-${id}` })),
    franchises: [{ id: D(21) }, { id: D(22) }],
    teams: [team(T1, D(21), 'Lakeside Owls', 1), team(T2, D(22), 'Hilltop Foxes', 2)],
    players: [
      { id: P1, season_id: S1, name: 'Cy Invented', jersey_number: 9, person_id: `person-${P1}` },
      { id: P2, season_id: S1, name: 'Di Madeup', jersey_number: 2, person_id: `person-${P2}` },
    ],
    rosters: [
      { player_id: P1, team_id: T1, sort_order: 1 },
      { player_id: P2, team_id: T2, sort_order: 1 },
    ],
    games: [
      {
        id: D(41),
        season_id: S1,
        week: 1,
        game_index: 1,
        home_team_id: T1,
        away_team_id: T2,
        scheduled_at: '2026-10-03T18:00:00+00:00',
        forfeit_team_id: null,
        status: 'final',
        clock_running: false,
        home_score: 55,
        away_score: 52,
      },
    ],
    stat_definitions: [
      { id: D(51), name: 'Points', slug: 'points', unit: null, sort_order: 1, scope: 'player' },
    ],
    game_stat_values: [
      { game_id: D(41), player_id: P1, stat_definition_id: D(51), value: 30, team_id: T1 },
    ],
    awards: [{ id: D(61), season_id: S1, week: 1, mvp: 'Cy Invented' }],
    sponsors: [
      {
        id: D(71),
        season_id: S1,
        type: 'gold',
        name: 'Made-up Garage',
        logo_url: null,
        label: 'Gold',
      },
    ],
  },
};
fs.mkdirSync('.local', { recursive: true });
const exportFile = path.resolve('.local/2.299-made-up-export.json');
fs.writeFileSync(exportFile, JSON.stringify(madeUpExport));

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
    LOCAL_SOURCE_EXPORT: exportFile,
    PUBLIC_BASE_URL: origin,
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}

const settings = `${origin}/${slug}/admin/settings`;
const settingsAwards = `${settings}?section=league&setting=awards`;
const settingsSite = `${settings}?section=league&setting=site`;
const wideness = (page) => page.evaluate(() => document.documentElement.scrollWidth);
const awardsPanel = (page) => page.locator('section.settings-awards');
const renameForms = (page) => awardsPanel(page).locator('form[data-form^="award-type-"]');
const sponsorsPanel = (page) => page.locator('section.settings-sponsors');
const sponsorRow = (page, name) =>
  sponsorsPanel(page).locator(`li[data-sponsor-row]:has(input[name="name"][value="${name}"])`);

// The league's own settings, each by its address (League, Scoring and stats, Privacy and
// public site, their rows), and the league's other pages under settings.
const leagueOwn = [
  '?section=league',
  '?section=league&setting=league-name',
  '?section=league&setting=short-name',
  '?section=league&setting=profile',
  '?section=league&setting=who-plays',
  '?section=league&setting=words',
  '?section=league&setting=logo',
  '?section=scoring',
  '?section=scoring&setting=reopen-minutes',
  '?section=scoring&setting=table-players',
  '?section=privacy',
  '?section=privacy&setting=publish',
  '?section=privacy&setting=public-names',
  '?section=privacy&setting=site-notice',
  // Features (step 2.174).
  '?section=features',
  '?section=features&setting=player-pages',
  '?section=features&setting=live-stats',
  '?section=features&setting=awards-page',
  '?section=features&setting=sponsors-page',
];
const otherPages = ['/setup', '/admins', '/export', '/delete'];

/**
 * What a page lets its reader set outside the awards and sponsors panels: every box,
 * choice and button in `main` that is not theirs, each named by its own mark.
 */
const settable = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('main input, main select, main textarea, main button')]
      .filter(
        (field) => field.closest('section.settings-awards, section.settings-sponsors') === null,
      )
      .filter((field) => !(field instanceof HTMLInputElement && field.type === 'hidden'))
      .map((field) => `${field.tagName.toLowerCase()}[name=${field.getAttribute('name') ?? ''}]`),
  );

/** The editor's context, signed in through "Be a made-up person", at phone width. */
let editorState;
async function editor(javaScriptEnabled = true) {
  const context = await browser.newContext({
    viewport: phone,
    javaScriptEnabled,
    ...(editorState === undefined ? {} : { storageState: editorState }),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return { context, page };
}

/** Renames the first award in League settings → Awards, waits for its "Saved", reads it back. */
async function rename(page, name) {
  await page.goto(settingsAwards);
  const form = renameForms(page).first();
  await form.locator('input[name="name"]').fill(name);
  await form.locator('button[type=submit]').click();
  await page.locator('.settings-row [data-said="saved"]').first().waitFor({ timeout: 15_000 });
  await page.goto(settingsAwards);
  const values = await renameForms(page)
    .locator('input[name="name"]')
    .evaluateAll((inputs) => inputs.map((input) => input.value));
  return values.includes(name);
}

/** Adds a sponsor to the current season in League settings → Your site; whether it is listed. */
async function addSponsor(page, name) {
  await page.goto(settingsSite);
  await page.waitForLoadState('networkidle');
  const add = sponsorsPanel(page).locator('form[data-form^="sponsor-add-"]').first();
  await add.locator('input[name="name"]').fill(name);
  await add.locator('input[name="tier"]').fill('Friend');
  await add.locator('button[type=submit]').first().click();
  await page.locator('section.settings-sponsors [data-said="saved"]').waitFor({ timeout: 15_000 });
  await page.goto(settingsSite);
  return (await sponsorRow(page, name).count()) === 1;
}

/** A PNG of `side` pixels square in one made-up color (as small-logos-test's). */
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
  const row = Buffer.from([0, ...Array.from({ length: side }, () => [0x6b, 0x1a, 0x3c]).flat()]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: side }, () => row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const notPng =
  'Only a PNG picture can be kept as a logo. With scripts off in this browser only a PNG can be sent: turn them on to use a JPEG or SVG picture, or choose a PNG.';
const logoAddress = new RegExp(`^/${slug}/logos/[0-9a-f-]{36}$`);
/** The sponsor's own Save form: the one of its row that holds the logo box. */
const sponsorForm = (page, name) => sponsorRow(page, name).locator('form:has(input[name="logo"])');

/** Sends a sponsor form and waits for the answer: a new page without scripts, else "Saved" or a refusal. */
async function send(page, form, button, scripts) {
  const click = form.getByRole('button', { name: button, exact: true }).click();
  if (scripts) {
    await click;
    await page
      .locator(
        'section.settings-sponsors [data-said="saved"], section.settings-sponsors [role=alert]',
      )
      .first()
      .waitFor({ timeout: 15_000 });
  } else {
    await Promise.all([page.waitForEvent('load'), click]);
  }
}

/** The logo addresses drawn beside `name` on a public page of the league. */
const publicLogos = async (page, address, name) => {
  await page.goto(address);
  return page
    .locator(`li.sponsor-card:has(.sponsor-name:text-is("${name}")) img.sponsor-logo`)
    .evaluateAll((all) => all.map((img) => img.getAttribute('src') ?? ''));
};

/** A sponsor's logo set, refused, replaced and removed in League settings → Your site. */
async function sponsorLogo(page, name, scripts, label) {
  await page.goto(settingsSite);
  await page.waitForLoadState('networkidle');
  const typed = `${name} Typed`;
  const sponsorId = await sponsorRow(page, name).getAttribute('data-sponsor-row');
  let form = sponsorForm(page, name);
  await form.locator('input[name="name"]').fill(typed);
  if (scripts) {
    // The page cannot draw it: it says so beside the box and keeps nothing in the box.
    await form.locator('input[name="logo"]').setInputFiles({
      name: 'not-a-picture.png',
      mimeType: 'image/png',
      buffer: Buffer.from('made-up text, not a picture'),
    });
    await form.locator('[data-logo-said="unreadable"]').waitFor({ timeout: 15_000 });
    note(`${label}: a file that is not a picture is said beside the box`, true);
  } else {
    await form.locator('input[name="logo"]').setInputFiles({
      name: 'cafe.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><rect width="9" height="9"/></svg>',
      ),
    });
    await send(page, form, 'Save', scripts);
    note(
      `${label}: an SVG sent without scripts is refused in plain words`,
      (await sponsorsPanel(page).locator('[role=alert]').filter({ hasText: notPng }).count()) === 1,
      (await sponsorsPanel(page).innerText()).slice(0, 300),
    );
    // Its own form, found by the sponsor's id (the name in its box is now the one typed).
    const own = sponsorsPanel(page).locator(
      `li[data-sponsor-row="${sponsorId}"] input[name="name"]`,
    );
    note(
      `${label}: the refused form keeps the name typed`,
      (await own.inputValue()) === typed,
      await own.inputValue(),
    );
    // Only the refused sponsor's form shows what was typed (step 2.323 review): every
    // sponsor's Save posts to one action, and without scripts React hands the answer to
    // each form of it; another sponsor's form showing the typed name would rename it.
    const others = sponsorsPanel(page).locator(
      `li[data-sponsor-row]:not([data-sponsor-row="${sponsorId}"]) form:has(input[name="logo"]) input[name="name"]`,
    );
    const otherNames = await others.evaluateAll((all) => all.map((box) => box.value));
    note(
      `${label}: no other sponsor's form shows the name typed`,
      otherNames.length > 0 && !otherNames.includes(typed),
      JSON.stringify(otherNames),
    );
    await page.goto(settingsSite);
  }
  const keep = async (side) => {
    await page.goto(settingsSite);
    await page.waitForLoadState('networkidle');
    form = sponsorForm(page, name);
    await form.locator('input[name="logo"]').setInputFiles({
      name: `cafe-${side}.png`,
      mimeType: 'image/png',
      buffer: logoPng(side),
    });
    if (scripts) await form.locator('[data-logo-said="ready"]').waitFor({ timeout: 15_000 });
    await send(page, form, 'Save', scripts);
  };
  await keep(40);
  const sponsorsPage = `${origin}/${slug}/sponsors`;
  const first = await publicLogos(page, sponsorsPage, name);
  note(
    `${label}: the sponsors page shows the logo beside the name`,
    first.length === 1 && logoAddress.test(first[0]),
    JSON.stringify(first),
  );
  const answer = first[0] === undefined ? null : await page.request.get(`${origin}${first[0]}`);
  note(
    `${label}: the logo is a PNG from the league's own address`,
    answer?.status() === 200 && answer.headers()['content-type'] === 'image/png',
    `${answer?.status()} ${answer?.headers()['content-type']}`,
  );
  const home = await publicLogos(page, `${origin}/${slug}`, name);
  note(
    `${label}: the home's sponsor block shows the logo`,
    home.length === 1 && home[0] === first[0],
    JSON.stringify(home),
  );
  note(
    `${label}: the home with a sponsor's logo fits 390 wide`,
    (await wideness(page)) <= phone.width,
  );
  const block = page.locator('[data-sponsors="home"]');
  if ((await block.count()) > 0) {
    await block.first().screenshot({ path: picture(`sponsor-logo-${scripts ? 'on' : 'off'}`) });
  }
  await keep(64);
  const second = await publicLogos(page, sponsorsPage, name);
  note(
    `${label}: a second logo replaces the first`,
    second.length === 1 && logoAddress.test(second[0]) && second[0] !== first[0],
    JSON.stringify([first, second]),
  );
  await page.goto(settingsSite);
  await page.waitForLoadState('networkidle');
  await send(
    page,
    sponsorRow(page, name).locator('form[data-form^="sponsor-logo-remove-"]'),
    'Remove logo',
    scripts,
  );
  const gone = await publicLogos(page, sponsorsPage, name);
  note(`${label}: "Remove logo" takes it away`, gone.length === 0, JSON.stringify(gone));
}

if (browser) {
  await step('the editor signs in', async () => {
    const { context, page } = await editor();
    await page.goto(`${origin}/signin/made-up-people`);
    await Promise.all([
      page.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
      page.getByRole('button', { name: 'Open Practice Transfer as Practice Editor' }).click(),
    ]);
    if (new URL(page.url()).pathname === '/signup/password') {
      await page.getByLabel('Password').fill('a made-up chosen password');
      await Promise.all([
        page.waitForURL((url) => url.pathname !== '/signup/password'),
        page.getByRole('button', { name: 'Save and sign in' }).click(),
      ]);
      await answerNameScreen(page, 'Made-up', 'Editor');
    }
    editorState = await context.storageState();
    await context.close();
  });
}

if (browser && editorState !== undefined) {
  for (const scripts of [true, false]) {
    const label = scripts ? 'scripts on' : 'scripts off';
    await step(`the editor's League settings, ${label}`, async () => {
      const { context, page } = await editor(scripts);
      try {
        const answer = await page.goto(settings);
        note(`${label}: League settings answers 200`, answer?.status() === 200);
        const rows = await page
          .locator('main .settings-row')
          .evaluateAll((items) => items.map((item) => item.getAttribute('data-row') ?? ''));
        note(
          `${label}: League settings lists only Awards and Your site`,
          JSON.stringify([...rows].sort()) === JSON.stringify(['awards', 'site']),
          JSON.stringify(rows),
        );
        note(
          `${label}: League settings has nothing else to set`,
          (await settable(page)).length === 0,
          JSON.stringify(await settable(page)),
        );
        const wide = await wideness(page);
        note(`${label}: League settings fits 390 wide`, wide <= phone.width, String(wide));
        await page.screenshot({
          path: picture(`editor-${scripts ? 'on' : 'off'}`),
          fullPage: true,
        });

        note(
          `${label}: renaming an award is saved`,
          await rename(page, `Editor Star ${scripts ? 'On' : 'Off'}`),
        );
        note(
          `${label}: the Awards page fits 390 wide`,
          (await wideness(page)) <= phone.width,
          String(await wideness(page)),
        );
        note(
          `${label}: adding a sponsor is saved`,
          await addSponsor(page, `Made-up Editor Cafe ${scripts ? 'On' : 'Off'}`),
        );
        note(
          `${label}: Your site fits 390 wide`,
          (await wideness(page)) <= phone.width,
          String(await wideness(page)),
        );
        await sponsorLogo(page, `Made-up Editor Cafe ${scripts ? 'On' : 'Off'}`, scripts, label);

        for (const query of leagueOwn) {
          await page.goto(`${settings}${query}`);
          const fields = await settable(page);
          note(
            `${label}: ${query} sets nothing of the league's`,
            fields.length === 0,
            fields.join(' '),
          );
          // The League section's own page lists the editor's two rows, as the list does.
          const drawn = await page
            .locator('main .settings-row')
            .evaluateAll((items) => items.map((item) => item.getAttribute('data-row') ?? ''));
          const allowed = query === '?section=league' ? ['awards', 'site'] : [];
          note(
            `${label}: ${query} lists ${allowed.length === 0 ? 'no setting' : 'only Awards and Your site'}`,
            JSON.stringify([...drawn].sort()) === JSON.stringify(allowed),
            JSON.stringify(drawn),
          );
        }
        for (const sub of otherPages) {
          const refused = await page.goto(`${settings}${sub}`);
          const fields = await settable(page);
          note(
            `${label}: settings${sub} is refused`,
            refused !== null && refused.status() >= 400 && fields.length === 0,
            `${refused?.status()} ${fields.join(' ')}`,
          );
        }
      } finally {
        await context.close();
      }
    });
  }
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Editor's League settings browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `Editor's League settings browser check passed: ${checked.length} checks in a real browser.`,
);
