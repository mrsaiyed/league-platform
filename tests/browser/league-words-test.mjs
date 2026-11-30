// Step 2.139: League settings → Words in a real browser, against the web app on its
// made-up stand-in (APP_ENV=test). Nothing leaves this computer; every league and person
// is made up. Builds the app first unless given --no-build.
//
// The owner, scripts OFF, calls the league's divisions "Conference"/"Conferences" and
// saves: a page answers the post and says "Saved" beside the Words form. Then, scripts
// ON, the owner calls its rounds "Week" (the plural left empty) and the answer is drawn
// in place, with no new page loaded. A reload shows both kept, and the empty boxes still
// empty. Markup typed into a box is refused, the box kept as typed and named, and nothing
// is saved. The page passes the accessibility check.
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
const settings = `${origin}/${league}/admin/settings`;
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
    let loads = 0;
    page.on('load', () => (loads += 1));
    await box(page, 'words.round.one').fill('Week', limit);
    const answer = await settingAnswer(page, section, saveButton(page), 60_000);
    note('scripts on: the save is said beside the form', answer.saved, answer.text);
    note('scripts on: no new page was loaded for the answer', loads === 0, `${loads} loads`);

    await page.reload(limit);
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
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`League words browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`League words browser check passed: ${checked.length} checks in a real browser.`);
