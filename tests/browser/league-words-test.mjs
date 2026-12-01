// Step 2.139: League settings → Words in a real browser, against the web app on its
// made-up stand-in (APP_ENV=test). Nothing leaves this computer; every league and person
// is made up. Builds the app first unless given --no-build.
//
// The owner, scripts OFF, calls the league's divisions "Conference"/"Conferences" and
// saves: a page answers the post and says "Saved" beside the Words form. Then, scripts
// ON, the owner calls its rounds "Week" (the plural left empty) and the answer is drawn
// in place, with no new page loaded. A reload shows both kept, and the empty boxes still
// empty. Markup typed into a box is refused, the box kept as typed and named, and nothing
// is saved. The page passes the accessibility check. North Valley then takes all four
// words, and no page the walk reaches says one of ours, in its text or its labels, hints
// and alt text; a refusal posted there (scripts off and on) says the league's word too.
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  settingAnswer,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';
import { liveGame } from './tracker-driver.mjs';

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
const league = 'quiet-pines';
// Words is a row of the League section with its own page (step 2.267, T-822).
const settings = `${origin}/${league}/admin/settings?section=league&setting=words`;
const box = (page, name) => page.locator(`form[data-form="league-words"] input[name="${name}"]`);
const section = 'section#settings-words';
const saveButton = (page) => page.locator(`${section} form[data-form="league-words"] button`);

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

const signedIn = async (javaScriptEnabled) => {
  const context = await browser.newContext({ javaScriptEnabled });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  return page;
};

if (browser) {
  await step('scripts off: the owner calls divisions "Conference"', async () => {
    const page = await signedIn(false);
    await page.goto(settings, limit);
    note('League settings has a Words part', (await page.locator(section).count()) === 1);
    await box(page, 'words.division.one').fill('Conference', limit);
    await box(page, 'words.division.many').fill('Conferences', limit);
    const answer = await settingAnswer(page, section, saveButton(page), 60_000);
    note('scripts off: the save is said beside the form', answer.saved, answer.text);
    note(
      'scripts off: it says what was saved',
      answer.text === "Saved: your league's own words.",
      answer.text,
    );
    note('scripts off: no accessibility problem', (await accessibilityProblems(page)).length === 0);
    await page.context().close();
  });

  await step('scripts on: the owner calls rounds "Week", answered in place', async () => {
    const page = await signedIn(true);
    await page.goto(settings, limit);
    await box(page, 'words.round.one').fill('Week', limit);
    const answer = await settingAnswer(page, section, saveButton(page), 60_000);
    note('scripts on: the save is said on the Words row', answer.saved, answer.text);
    // A save comes back to its section, scripts on or off (T-822, S-242): the League
    // section's own page, at the Words row, not Words' own page.
    const back = new URL(page.url());
    note(
      'scripts on: the save comes back to the League section at the Words row',
      back.searchParams.get('section') === 'league' &&
        !back.searchParams.has('setting') &&
        back.hash === '#settings-words',
      page.url(),
    );

    // Words' own page again, freshly loaded.
    await page.goto(settings, limit);
    const values = {};
    for (const name of [
      'words.division.one',
      'words.division.many',
      'words.round.one',
      'words.round.many',
      'words.teamLeader.one',
      'words.club.many',
    ]) {
      values[name] = await box(page, name).inputValue(limit);
    }
    note(
      'after a reload both words are kept and the empty boxes are still empty',
      JSON.stringify(values) ===
        JSON.stringify({
          'words.division.one': 'Conference',
          'words.division.many': 'Conferences',
          'words.round.one': 'Week',
          'words.round.many': '',
          'words.teamLeader.one': '',
          'words.club.many': '',
        }),
      JSON.stringify(values),
    );

    await box(page, 'words.club.one').fill('<b>Club</b>', limit);
    await saveButton(page).click(limit);
    const alert = page.locator(`${section} [data-problem="league-words"]`).first();
    await alert.waitFor(limit);
    const alertText = (await alert.innerText(limit)).trim();
    note(
      'markup is refused: no "Saved" line stands beside the form',
      (await page.locator(`${section} [data-said="saved"]`).count()) === 0,
    );
    note(
      'the refusal names the box and says why',
      alertText.includes('In place of "club"') && alertText.includes('at most 30 characters'),
      alertText,
    );
    note(
      'the refused box keeps what was typed',
      (await box(page, 'words.club.one').inputValue(limit)) === '<b>Club</b>',
    );
    await page.reload(limit);
    note(
      'after the refusal nothing new is kept',
      (await box(page, 'words.club.one').inputValue(limit)) === '' &&
        (await box(page, 'words.round.one').inputValue(limit)) === 'Week',
    );
    await page.context().close();
  });
  // The done test of step 2.139: a league whose divisions are "Conference" and whose rounds
  // are "Week" shows neither "Division" nor "Round" on any public or admin page this walk
  // reaches, and its own words do show. North Valley has teams, divisions, games and a
  // schedule; the Words form's own labels (which name our word it replaces) are left out.
  await step('a league with "Conference" and "Week" shows neither word of ours', async () => {
    const page = await signedIn(false);
    const nv = `${origin}/north-valley`;
    await page.goto(`${nv}/admin/settings?section=league&setting=words`, limit);
    await box(page, 'words.division.one').fill('Conference', limit);
    await box(page, 'words.round.one').fill('Week', limit);
    await box(page, 'words.teamLeader.one').fill('Skipper', limit);
    await box(page, 'words.club.one').fill('School', limit);
    const answer = await settingAnswer(page, section, saveButton(page), 60_000);
    note('North Valley: its words are saved', answer.saved, answer.text);

    const ours = /\b(divisions?|rounds?|captains?|clubs?)\b/i;
    const fixed = [
      '',
      '/schedule',
      '/standings',
      '/teams',
      '/stats',
      '/admin',
      '/admin/games',
      '/admin/games/scorekeepers',
      '/admin/people',
      '/admin/schedule',
      '/admin/schedule/import',
      '/admin/schedule/venues',
      '/admin/season',
      '/admin/season/divisions',
      '/admin/settings?section=league',
      '/admin/settings/activity',
      '/admin/settings/admins',
      '/admin/settings/bin',
      '/admin/settings/export',
      '/admin/settings/hand-over',
      '/admin/settings/delete',
      '/invitation',
      '/admin/standings',
      '/admin/teams',
    ];
    // One page of each kind that has an id, by the first link to one on its list.
    const followed = [
      ['/schedule', /^\/north-valley\/games\/[^/]+$/],
      ['/teams', /^\/north-valley\/teams\/[^/]+$/],
      ['/stats', /^\/north-valley\/players\/[^/]+$/],
      ['/admin/games', /^\/north-valley\/admin\/games\/(?!scorekeepers$)[^/]+$/],
      ['/admin/teams', /^\/north-valley\/admin\/teams\/[^/]+$/],
      ['/admin/people', /^\/north-valley\/admin\/people\/[^/]+$/],
    ];
    const addresses = [...fixed.map((p) => `${nv}${p}`), `${nv}/my`];
    for (const [list, shape] of followed) {
      await page.goto(`${nv}${list}`, limit);
      const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href')));
      const found = hrefs.find((h) => h !== null && shape.test(new URL(h, origin).pathname));
      note(`a link to follow from ${list}`, found !== undefined);
      if (found !== undefined) addresses.push(new URL(found, origin).href);
    }
    // The seed's live game's scoring screen. Its edit page (the tracked grid) opens only for
    // a game scored with the tracker, which no seed holds, so the walk cannot reach it.
    addresses.push(`${nv}/score/${liveGame}`);
    let theirs = 0;
    for (const address of addresses) {
      const response = await page.goto(address, limit);
      const status = response?.status() ?? 0;
      note(`${address} opens`, status === 200, String(status));
      const text = await page.evaluate(() => {
        const shown = document.body.cloneNode(true);
        shown.querySelector('section#settings-words')?.remove();
        // innerText of a node outside the document is its textContent: drop what is never shown.
        for (const hidden of shown.querySelectorAll('script, style, template, noscript'))
          hidden.remove();
        // What is never shown as text but is read out or shown on hover: names, hints, alt.
        const named = [...shown.querySelectorAll('[aria-label], [title], [placeholder], [alt]')]
          .flatMap((el) =>
            ['aria-label', 'title', 'placeholder', 'alt'].map((a) => el.getAttribute(a)),
          )
          .filter((v) => v !== null);
        return `${document.title}\n${shown.textContent ?? ''}\n${named.join('\n')}`;
      });
      const said = text.match(ours);
      note(`${address} says none of our four words`, said === null, said?.[0] ?? '');
      if (/\b(Conferences?|Weeks?|Skippers?|Schools?)\b/.test(text)) theirs += 1;
    }
    note("the league's own words show on its pages", theirs >= 5, `${theirs} pages`);
    await page.context().close();
  });
  // An action's answer is worded outside a page render (T-778): a refusal posted in North
  // Valley, scripts off (a page answers the post) and on (drawn in place), says "conference".
  for (const scripts of [false, true]) {
    await step(`scripts ${scripts ? 'on' : 'off'}: a refused post says "conference"`, async () => {
      const page = await signedIn(scripts);
      await page.goto(`${origin}/north-valley/admin/season/divisions`, limit);
      const taken = await page
        .locator('form[data-form="change"] input[name="name"]')
        .first()
        .inputValue(limit);
      const add = page.locator('form[data-form="add"]');
      await add.locator('input[name="name"]').fill(taken, limit);
      await add.locator('button[type="submit"]').first().click(limit);
      const alert = add.getByRole('alert');
      await alert.waitFor(limit);
      const said = (await alert.innerText(limit)).trim();
      note(
        `scripts ${scripts ? 'on' : 'off'}: the refusal says "conference", not "division"`,
        /\bconference\b/i.test(said) && !/\bdivisions?\b/i.test(said),
        said,
      );
      await page.context().close();
    });
  }
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`League words browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`League words browser check passed: ${checked.length} checks in a real browser.`);
