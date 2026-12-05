// Step 2.269's Done test (S-227, S-228): the empty made-up league Still Waters starts "not
// set up" (LOCAL_NOT_SET_UP, the stand-in's world only; every other league arrives set
// up). Its owner signs in, is offered the set-up on the admin home, chooses each kind in
// turn and sees its preset on the later screens (who plays, how many groups and their
// word, the game rules) and in League settings (the word) and Season settings (the
// rules); the type screen asks first, showing what would change, wherever the season's
// rules are no longer the plain starting values; "I'll set it all myself" leaves the
// platform's plain starting values. Then each screen is answered and the settings show the
// answers; the league is no longer offered the set-up, and a league already set up never
// is. Choosing another kind later, from League settings, shows what would change and
// changes nothing until the owner says yes. All at 390 wide with scripts off. Pages are
// found by their own marks; no check passes on a timeout.
import path from 'node:path';
import {
  accessibilityProblems,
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
const limit = { timeout: 60_000 };
const league = 'still-waters';
const skipped = 'harbor-city';
const leftAtOnce = 'reed-marsh';
const setupAt = (query = '') => `${origin}/${league}/admin/settings/setup${query}`;
const wordsAt = `${origin}/${league}/admin/settings?section=league&setting=words`;
// Season settings' scoring section: how games are recorded and the statistics kept.
const seasonAt = `${origin}/${league}/admin/season?section=scoring`;
const live = 'Live tracking: a scorekeeper records each play during the game';
const finalOnly = 'Final score only';
const standard = 'Points, 3-pointers, free throws, fouls and minutes';
const pointsFouls = 'Points and fouls';

// Each kind's preset, written out by hand from the design table (step 2.270, section 2),
// in the order they are chosen; `asks` is whether the type screen must show what would
// change first (the season's rules are then no longer the plain starting values).
const kinds = [
  {
    type: 'school',
    who: 'youth',
    name: 'School league',
    asks: false,
    groups: '1',
    groupsLabel: 'Districts',
    word: 'District',
    game: '4 quarters of 8 min',
    recording: finalOnly,
    statistics: standard,
  },
  {
    type: 'youth',
    who: 'youth',
    name: 'Youth league',
    asks: true,
    groups: '1',
    groupsLabel: 'Age groups',
    word: 'Age group',
    game: '4 quarters of 6 min',
    recording: finalOnly,
    statistics: pointsFouls,
  },
  {
    type: 'recreational',
    who: 'adult',
    name: 'Adult league',
    asks: true,
    groups: '2',
    groupsLabel: 'Conferences',
    word: 'Conference',
    game: '2 halves of 20 min',
    recording: live,
    statistics: standard,
  },
  {
    // "I'll set it all myself": the platform's plain values, ours word, no groups; it asks
    // nothing, for the adult preset's rules are the plain starting values themselves.
    type: 'own',
    // Suggests nothing: who plays stays what the stand-in's Still Waters holds, adults (an
    // answer its seed gave; a league made from nothing holds none and is under-18s).
    who: 'adult',
    name: 'I’ll set it all myself',
    asks: false,
    groups: '0',
    groupsLabel: 'Divisions',
    word: '',
    game: '2 halves of 20 min',
    recording: live,
    statistics: standard,
  },
];

if (built) {
  server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    // The test's own league that is not set up (step 2.269, the stand-in's world only).
    // Harbor City too (fix 1): skipped with scripts on, and the whole set-up skipped from
    // its first screen, without touching Still Waters' walk.
    // Reed Marsh: the whole set-up skipped from its first screen with scripts off.
    LOCAL_NOT_SET_UP: `${league},${skipped},${leftAtOnce}`,
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server, [
      { address: `/${league}/admin`, cookie: 'srl_session=local-owner-token' },
    ]);
    browser = await launch();
  });
}

const signedIn = async (scripts = false) => {
  const context = await browser.newContext({
    javaScriptEnabled: scripts,
    viewport: { width: 390, height: 844 },
  });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  return page;
};
/** Taps a button or link with scripts off and waits for the page the post or link leads to. */
const tap = async (page, locator) => {
  await Promise.all([page.waitForEvent('load', limit), locator.click(limit)]);
};
/** Nothing at 390 wide reaches past the screen's edge. */
const fits = async (page, label) => {
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  note(`390 wide: ${label} fits the screen`, wide);
};
const screenOf = (page) =>
  page.locator('form.league-setup-form').first().getAttribute('data-setup-step', limit);
const offerCount = (page) => page.locator('.league-setup-offer').count();
// Pictures for a person to look at (step 2.277), only when asked for: LEAGUE_SETUP_PICTURES.
const pictures = process.env.LEAGUE_SETUP_PICTURES;
const picture = async (page, name) => {
  if (pictures)
    await page.screenshot({ path: path.join(pictures, `${name}-390.png`), fullPage: true });
};
/** A heading's words drawn on the screen exactly once (no title and legend twice, step 2.277). */
const saidOnce = async (page, words, label) => {
  const shown = await page.getByText(words, { exact: true }).evaluateAll(
    (all) =>
      all.filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 1 && box.height > 1 && getComputedStyle(el).visibility !== 'hidden';
      }).length,
  );
  note(`${label}: "${words}" is said once on the screen`, shown === 1, `${shown} times`);
};
/**
 * The type question as the mock draws it (step 2.277): four separate cards, each a box of its
 * own with an edge, apart from the next, each the label of its radio button, the name in bold
 * on a line of its own above the line under it.
 */
const cardsAsDesigned = async (page, label) => {
  const cards = await page.locator('fieldset.league-setup-choices label').evaluateAll((all) =>
    all.map((card) => {
      const box = card.getBoundingClientRect();
      const style = getComputedStyle(card);
      const radio = card.querySelector('input[type="radio"]');
      const name = card.querySelector('strong');
      const line = card.querySelector('strong + span');
      const inside = (el) => {
        const b = el?.getBoundingClientRect();
        return (
          b !== undefined &&
          b.left >= box.left &&
          b.right <= box.right &&
          b.top >= box.top &&
          b.bottom <= box.bottom
        );
      };
      return {
        top: box.top,
        bottom: box.bottom,
        edge: parseFloat(style.borderTopWidth) >= 1 && style.borderTopStyle !== 'none',
        bold: name === null ? 0 : Number(getComputedStyle(name).fontWeight),
        nameAbove:
          name !== null &&
          line !== null &&
          name.getBoundingClientRect().bottom <= line.getBoundingClientRect().top + 1,
        inside: inside(radio) && inside(name) && inside(line),
      };
    }),
  );
  note(`${label}: four answers`, cards.length === 4, `${cards.length}`);
  const apart = cards.every((card, at) => at === 0 || card.top > cards[at - 1].bottom + 4);
  note(
    `${label}: each answer is a card of its own, apart from the next`,
    apart,
    JSON.stringify(cards),
  );
  note(
    `${label}: each card has an edge, its radio, a bold name and a line under it inside it`,
    cards.every((card) => card.edge && card.inside && card.bold >= 600 && card.nameAbove),
    JSON.stringify(cards),
  );
};
/** "Starting settings" as the mock draws it: one panel of rows, name left, value right, a chevron. */
const panelAsDesigned = async (page, label) => {
  const panel = page.locator('ul.league-setup-rules');
  note(`${label}: the starting settings are one panel`, (await panel.count()) === 1);
  const drawn = await panel.evaluate((list) => {
    const style = getComputedStyle(list);
    const rows = [...list.querySelectorAll(':scope > li > a')].map((row) => {
      const box = row.getBoundingClientRect();
      const name = row.querySelector('.settings-row-name').getBoundingClientRect();
      const value = row.querySelector('.settings-row-value').getBoundingClientRect();
      return {
        nameLeft: name.left - box.left < 24,
        valueRight: box.right - value.right < 48 && value.left >= name.right,
        // Side by side, never the value on a line under the name: their heights overlap
        // (a value wrapped to two lines sits centred beside the name).
        oneLine: value.top < name.bottom && value.bottom > name.top,
        chevron: getComputedStyle(row, '::after').content.includes('›'),
      };
    });
    return {
      background: style.backgroundColor,
      edge: parseFloat(style.borderTopWidth) >= 1,
      rows,
    };
  });
  note(
    `${label}: the panel is white-filled and edged`,
    drawn.edge && drawn.background !== 'rgba(0, 0, 0, 0)' && drawn.background !== 'transparent',
    drawn.background,
  );
  note(
    `${label}: every row has its name left, its value right beside it and a chevron`,
    drawn.rows.length >= 7 &&
      drawn.rows.every((row) => row.nameLeft && row.valueRight && row.oneLine && row.chevron),
    JSON.stringify(drawn.rows),
  );
};

if (browser) {
  const page = await signedIn();

  await step('a league already set up is never offered the set-up', async () => {
    await page.goto(`${origin}/north-valley/admin`, limit);
    await page.locator('main').first().waitFor(limit);
    note('North Valley (set up): its admin home offers no set-up', (await offerCount(page)) === 0);
    await page.goto(`${origin}/north-valley/admin/settings/setup`, limit);
    note(
      'North Valley: the set-up page asks only for another kind',
      (await page.locator('main[data-setup="later"]').count()) === 1 &&
        (await page.locator('form[data-setup-step="place"]').count()) === 0,
    );
  });

  await step('the empty league is offered the set-up', async () => {
    await page.goto(`${origin}/${league}/admin`, limit);
    const offer = page.locator('.league-setup-offer');
    await offer.waitFor(limit);
    note('Still Waters: the admin home offers the set-up', (await offerCount(page)) === 1);
    await fits(page, 'the admin home with the offer');
    await tap(page, offer.getByRole('link', { name: 'Set up the league', exact: true }));
    note('the offer opens the type question first', (await screenOf(page)) === 'type');
    await fits(page, 'the type question');
    await cardsAsDesigned(page, 'the type question');
    await saidOnce(page, 'What kind of league is it?', 'the type question');
    for (const skip of ['Skip this question', 'Skip the set-up']) {
      const button = page.getByRole('button', { name: skip, exact: true });
      note(`the type question offers "${skip}"`, (await button.count()) === 1);
      // Drawn as the mock's plain "Skip" (fix 1, L4): no edge, underlined words.
      const drawn = await button.evaluate((b) => {
        const style = getComputedStyle(b);
        return {
          edge: parseFloat(style.borderTopWidth) + parseFloat(style.borderLeftWidth),
          line: style.textDecorationLine,
        };
      });
      note(
        `"${skip}" is plain underlined words, no edge`,
        drawn.edge === 0 && drawn.line.includes('underline'),
        JSON.stringify(drawn),
      );
    }
    await picture(page, 'league-setup-type');
    const problems = await accessibilityProblems(page);
    note('the type question: no accessibility problem', problems.length === 0, problems.join('; '));
    // Fix 1 (H1): a fresh type question has no answer chosen and its radios are required;
    // "Skip this question" still goes on, saving nothing.
    note(
      'the fresh type question has no answer chosen',
      (await page.locator('input[name="type"]:checked').count()) === 0,
    );
    await tap(page, page.getByRole('button', { name: 'Skip this question', exact: true }));
    note(
      'scripts off: "Skip this question" on the fresh type question reaches name and place',
      (await screenOf(page)) === 'place',
      page.url(),
    );
    await page.goto(`${origin}/${league}/admin`, limit);
    note(
      'scripts off: the skip saved nothing, the set-up still offered',
      (await offerCount(page)) === 1,
    );
  });

  await step('scripts off: the whole set-up skipped from its first screen', async () => {
    await page.goto(`${origin}/${leftAtOnce}/admin`, limit);
    note('Reed Marsh: the admin home offers the set-up', (await offerCount(page)) === 1);
    await page.goto(`${origin}/${leftAtOnce}/admin/settings/setup?step=type`, limit);
    await tap(page, page.getByRole('button', { name: 'Skip the set-up', exact: true }));
    note(
      'scripts off: "Skip the set-up" from the first screen reaches the admin home',
      new URL(page.url()).pathname === `/${leftAtOnce}/admin`,
      page.url(),
    );
    note('scripts off: the home no longer offers the set-up', (await offerCount(page)) === 0);
  });

  await step('scripts on: the fresh type question skipped, then the whole set-up', async () => {
    const live = await signedIn(true);
    const setupOf = (query) => `${origin}/${skipped}/admin/settings/setup${query}`;
    await live.goto(`${origin}/${skipped}/admin`, limit);
    note('Harbor City: the admin home offers the set-up', (await offerCount(live)) === 1);
    await live.goto(setupOf('?step=type'), limit);
    note(
      'scripts on: the fresh type question has no answer chosen',
      (await live.locator('form[data-setup-step="type"] input[name="type"]:checked').count()) === 0,
    );
    await Promise.all([
      live.waitForURL((url) => url.searchParams.get('step') === 'place', limit),
      live.getByRole('button', { name: 'Skip this question', exact: true }).click(limit),
    ]);
    await live.locator('form[data-setup-step="place"]').waitFor(limit);
    note(
      'scripts on: "Skip this question" reaches name and place',
      (await screenOf(live)) === 'place',
    );
    await live.goto(setupOf('?step=type'), limit);
    await Promise.all([
      live.waitForURL((url) => url.pathname === `/${skipped}/admin`, limit),
      live.getByRole('button', { name: 'Skip the set-up', exact: true }).click(limit),
    ]);
    await live.locator('main').first().waitFor(limit);
    note(
      'scripts on: "Skip the set-up" from the first screen reaches the admin home',
      new URL(live.url()).pathname === `/${skipped}/admin`,
      live.url(),
    );
    note('scripts on: the home no longer offers the set-up', (await offerCount(live)) === 0);
    await live.context().close();
  });

  for (const kind of kinds) {
    await step(`${kind.name}: its preset on the later screens and in the settings`, async () => {
      await page.goto(setupAt('?step=type'), limit);
      // Step 2.311: each kind names its starting design and the pages it starts, beside a
      // small drawn picture of the design (part b: a swatch card in the design's colors).
      const look = page.locator(`[data-setup-look="${kind.type}"]`);
      // The line itself, not the picture's two letters beside it (hidden from screen readers).
      const lookText = (await look.count()) === 1 ? await look.locator('small').innerText() : '';
      note(
        `${kind.name}: the kind names its starting design and pages`,
        /^Starts in the \S+ design\. /.test(lookText) &&
          (await look.locator('.league-setup-look-picture').count()) === 1,
        lookText,
      );
      // The pictures are drawn in each design's own colors: the band of two kinds is the same
      // color exactly when they start in the same design, and never left blank.
      const bands = await page.locator('[data-setup-look]').evaluateAll((els) =>
        els.map((el) => {
          const band = el.querySelector('[data-swatch] .league-setup-swatch-band');
          return {
            design: el.getAttribute('data-design'),
            swatch: el.querySelector('[data-swatch]')?.getAttribute('data-swatch') ?? '',
            band: band === null ? '' : getComputedStyle(band).backgroundColor,
          };
        }),
      );
      note(
        `${kind.name}: each kind's picture is drawn in its own design's colors`,
        bands.length === kinds.length &&
          new Set(bands.map((b) => b.design)).size > 1 &&
          bands.every(
            (a) =>
              a.swatch === a.design &&
              /^rgb\(/.test(a.band) &&
              bands.every((b) => (a.design === b.design) === (a.band === b.band)),
          ),
        JSON.stringify(bands),
      );
      await page.locator(`input[name="type"][value="${kind.type}"]`).check(limit);
      await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
      const ask = page.locator(`[data-setup-ask="${kind.type}"]`);
      const asked = (await ask.count()) === 1;
      note(
        `${kind.name}: the type screen ${kind.asks ? 'asks first' : 'saves at once'}`,
        asked === kind.asks,
      );
      if (asked) {
        const rows = await ask.locator('tbody tr').count();
        note(`${kind.name}: what would change is listed`, rows > 0, `${rows} rows`);
        await fits(page, `${kind.name}: what would change`);
        const problems = await accessibilityProblems(page);
        note(
          `${kind.name}: the question has no accessibility problem`,
          problems.length === 0,
          problems.join('; '),
        );
        await tap(page, ask.getByRole('button', { name: 'Use these settings', exact: true }));
      }
      note(`${kind.name}: then the name and place screen`, (await screenOf(page)) === 'place');
      await tap(page, page.getByRole('button', { name: 'Skip this question', exact: true }));
      note(`${kind.name}: skipped to who plays`, (await screenOf(page)) === 'who');
      // The kind preselects who plays, the screen not yet answered in this set-up (S-255);
      // "I'll set it all myself" suggests nothing: what the league holds.
      const audience = await page
        .locator('input[name="audience"]:checked')
        .getAttribute('value', limit);
      note(
        `${kind.name}: who plays starts at the kind's answer (${kind.who})`,
        audience === kind.who,
        String(audience),
      );
      await saidOnce(page, 'Who plays?', `${kind.name}: who plays`);
      await tap(page, page.getByRole('button', { name: 'Skip this question', exact: true }));
      note(`${kind.name}: skipped to the divisions`, (await screenOf(page)) === 'divisions');
      const groups = page.locator('#league-setup-divisions');
      note(
        `${kind.name}: the groups start at ${kind.groups}`,
        (await groups.inputValue(limit)) === kind.groups,
        await groups.inputValue(limit),
      );
      const label = (
        await page.locator('label[for="league-setup-divisions"]').innerText(limit)
      ).trim();
      note(
        `${kind.name}: the groups are called ${kind.groupsLabel}`,
        label === kind.groupsLabel,
        label,
      );
      const teamsLabel = (
        await page.locator('label[for="league-setup-teams"]').innerText(limit)
      ).trim();
      const teamsWord = kind.type === 'school' ? 'About how many schools' : 'About how many teams';
      note(`${kind.name}: the team word is the kind's`, teamsLabel === teamsWord, teamsLabel);
      await fits(page, `${kind.name}: the divisions screen`);
      await tap(page, page.getByRole('button', { name: 'Skip this question', exact: true }));
      note(`${kind.name}: skipped to the starting settings`, (await screenOf(page)) === 'rules');
      const rules = await page.locator('ul.league-setup-rules').innerText(limit);
      note(`${kind.name}: the game is ${kind.game}`, rules.includes(kind.game), rules);
      note(
        `${kind.name}: games are recorded as the preset says`,
        rules.includes(kind.recording),
        rules,
      );
      note(`${kind.name}: the statistics are the preset's`, rules.includes(kind.statistics), rules);
      // The mock's lines (fix 2): Bonus, Words and Who plays; each line leads to its section.
      for (const line of ['Bonus', 'Words', 'Who plays']) {
        note(`${kind.name}: the starting settings show ${line}`, rules.includes(line), rules);
      }
      const gameLink = await page
        .locator('ul.league-setup-rules a')
        .first()
        .getAttribute('href', limit);
      note(
        `${kind.name}: the game line leads to the game section`,
        gameLink?.includes('section=game') === true,
        String(gameLink),
      );
      await fits(page, `${kind.name}: the starting settings`);
      await panelAsDesigned(page, `${kind.name}: the starting settings`);
      await saidOnce(page, 'Starting settings', `${kind.name}: the starting settings`);
      if (kind.type === 'school') await picture(page, 'league-setup-rules-school');

      await page.goto(wordsAt, limit);
      const word = await page
        .locator('form[data-form="league-words"] input[name="words.division.one"]')
        .inputValue(limit);
      note(
        `${kind.name}: League settings' word for a group is "${kind.word}"`,
        word === kind.word,
        word,
      );
      await page.goto(seasonAt, limit);
      const season = await page.locator('main').first().innerText(limit);
      note(
        `${kind.name}: Season settings records games as the preset says`,
        season.includes(kind.recording),
      );
      note(
        `${kind.name}: Season settings keeps the preset's statistics`,
        season.includes(kind.statistics),
      );
      await page.goto(`${origin}/${league}/admin`, limit);
      note(
        `${kind.name}: not finished, the admin home still offers the set-up`,
        (await offerCount(page)) === 1,
      );
    });
  }

  await step('who plays answered in this set-up stays over the kind (S-255)', async () => {
    await page.goto(setupAt('?step=type'), limit);
    await page.locator('input[name="type"][value="recreational"]').check(limit);
    await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
    const ask = page.locator('[data-setup-ask="recreational"]');
    if ((await ask.count()) === 1) {
      await tap(page, ask.getByRole('button', { name: 'Use these settings', exact: true }));
    }
    note(
      'answered: the adult kind chosen, on to name and place',
      (await screenOf(page)) === 'place',
    );
    await page.goto(setupAt('?step=who'), limit);
    const checked = () =>
      page.locator('input[name="audience"]:checked').getAttribute('value', limit);
    note(
      'answered: before an answer, the adult kind preselects adults',
      (await checked()) === 'adult',
    );
    await page.locator('input[name="audience"][value="youth"]').check(limit);
    await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
    note('answered: under-18s saved, on to the divisions', (await screenOf(page)) === 'divisions');
    await page.goto(setupAt('?step=who'), limit);
    const kept = await checked();
    note(
      "answered: the admin's under-18s stays chosen over the adult kind",
      kept === 'youth',
      String(kept),
    );
    await page.goto(setupAt('?step=rules'), limit);
    const rules = await page.locator('ul.league-setup-rules').innerText(limit);
    note(
      'answered: the starting settings show who plays as saved',
      rules.includes('Under-18s'),
      rules,
    );
  });

  await step('each screen answered, and the settings show the answers', async () => {
    await page.goto(setupAt('?step=type'), limit);
    await page.locator('input[name="type"][value="school"]').check(limit);
    await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
    note(
      'answering: the school kind saves at once from the plain values',
      (await screenOf(page)) === 'place',
    );
    await page.locator('#league-setup-name').fill('Still Waters Hoops', limit);
    await page.locator('#league-setup-city').fill('Riverton', limit);
    await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
    note('answering: name and place saved, on to who plays', (await screenOf(page)) === 'who');
    await page.locator('input[name="audience"][value="youth"]').check(limit);
    await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
    note('answering: who plays saved, on to the divisions', (await screenOf(page)) === 'divisions');
    await page.locator('#league-setup-divisions').fill('2', limit);
    await page.locator('#league-setup-teams').fill('10', limit);
    await tap(page, page.getByRole('button', { name: 'Next', exact: true }));
    note(
      'answering: the divisions saved, on to the starting settings',
      (await screenOf(page)) === 'rules',
    );
    await tap(page, page.getByRole('button', { name: 'Looks right', exact: true }));
    note(
      'answering: "Looks right" ends on the admin home',
      new URL(page.url()).pathname === `/${league}/admin`,
      page.url(),
    );
    note('answering: the admin home no longer offers the set-up', (await offerCount(page)) === 0);
    await page.goto(`${origin}/${league}/admin/settings?section=league`, limit);
    const settings = await page.locator('main').first().innerText(limit);
    note(
      'answering: League settings shows the city',
      settings.includes('Riverton'),
      settings.slice(0, 400),
    );
    await page.goto(`${origin}/${league}/admin/season/divisions`, limit);
    const divisions = await page.locator('main').first().innerText(limit);
    note(
      "answering: the two empty groups are the preset's Districts",
      divisions.includes('District 1') && divisions.includes('District 2'),
      divisions.slice(0, 400),
    );
  });

  await step('another kind later, from League settings: nothing changes until yes', async () => {
    await page.goto(`${origin}/${league}/admin/settings`, limit);
    await tap(page, page.locator('a[data-setup-link]'));
    note(
      'League settings leads to the kind of league',
      (await page.locator('main[data-setup="later"]').count()) === 1,
    );
    await page.locator('input[name="type"][value="youth"]').check(limit);
    await tap(page, page.getByRole('button', { name: 'See what changes', exact: true }));
    const ask = page.locator('[data-setup-ask="youth"]');
    note('later: choosing youth shows what would change', (await ask.count()) === 1);
    const listed = await ask.innerText(limit);
    note('later: the statistics change is listed', listed.includes(pointsFouls), listed);
    await fits(page, 'later: what would change');
    await page.goto(seasonAt, limit);
    note(
      'later: before yes, Season settings is unchanged',
      !(await page.locator('main').first().innerText(limit)).includes(pointsFouls),
    );
    await page.goto(setupAt('?step=type&ask=youth'), limit);
    await tap(page, page.getByRole('button', { name: 'Use these settings', exact: true }));
    const said = await page.locator('[role="status"][data-kind="saved"]').innerText(limit);
    note('later: yes says it is saved', said.includes('Youth league'), said);
    await page.goto(seasonAt, limit);
    note(
      'later: after yes, Season settings has the youth statistics',
      (await page.locator('main').first().innerText(limit)).includes(pointsFouls),
    );
    await page.goto(`${origin}/${league}/admin`, limit);
    note('later: the admin home still offers no set-up', (await offerCount(page)) === 0);
  });
  await page.context().close();
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`League set-up browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`League set-up browser check passed: ${checked.length} checks in a real browser.`);
