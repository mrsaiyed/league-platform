// Step 2.285: League settings → Your site in a real browser, against the web app on its
// made-up stand-in (APP_ENV=test). Nothing leaves this computer; every league and person
// is made up. Builds the app first unless given --no-build.
//
// The owner, scripts off, fills the four boxes (a description, an About with a script tag
// typed in it, Rules and a contact link) and saves: "Saved" is said beside the form. The
// home shows the description under the league's name and the contact link with the email
// at its foot; the menu holds About and Rules; the About page shows the script tag as the
// words typed, not as a script; the Rules page shows its paragraphs. Then About is emptied:
// the menu has no About and its address is not found, while Rules stays.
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
const settings = `${origin}/${league}/admin/settings?section=league&setting=site`;
const section = 'section#settings-site';
const form = 'form[data-form="league-site"]';
const box = (page, name) => page.locator(`${form} [name="${name}"]`);
const saveButton = (page) => page.locator(`${section} ${form} button`);
const attack = '<script>window.__attacked = 1</script>';
const texts = {
  description: 'Made-up Friday nights since 2015',
  about: `We play on made-up Fridays.\n\nEveryone is welcome. ${attack}`,
  rules: 'Two halves of 20 minutes.\nNo dunking in warm-ups.',
  contactLink: 'https://social.example.org/made-up-league',
};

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

const save = async (page, values) => {
  await page.goto(settings, limit);
  for (const [name, value] of Object.entries(values)) {
    // A tick is set, a box is typed into.
    if (typeof value === 'boolean') await box(page, name).setChecked(value, limit);
    else await box(page, name).fill(value, limit);
  }
  return settingAnswer(page, section, saveButton(page), 60_000);
};

const menuLinks = async (page) =>
  page
    .locator('header.site-header nav a, header.site-header .site-menu a')
    .evaluateAll((links) => links.map((link) => new URL(link.href).pathname));

if (browser) {
  await step('scripts off: the owner fills the four boxes', async () => {
    const page = await signedIn(false);
    await page.goto(settings, limit);
    note('League settings has a Your site part', (await page.locator(section).count()) === 1);
    note(
      'About is a box of several lines',
      (await box(page, 'about').evaluate((e) => e.tagName)) === 'TEXTAREA',
    );
    const answer = await save(page, texts);
    note('scripts off: the save is said beside the form', answer.saved, answer.text);
    note('scripts off: no accessibility problem', (await accessibilityProblems(page)).length === 0);
    await page.context().close();
  });

  await step('the home, the menu, About and Rules show the texts', async () => {
    const page = await signedIn(true);
    await page.goto(`${origin}/${league}`, limit);
    const hero = (await page.locator('.ui-hero-text').first().innerText(limit)).trim();
    note('the home shows the description under the name', hero === texts.description, hero);
    const contact = page.locator('[data-league-contact]');
    const contactText = (await contact.innerText(limit)).trim();
    const href = await contact.locator(`a[href="${texts.contactLink}"]`).count();
    note('the foot shows the contact link', href === 1, contactText);
    // S-283 (fix round 1): the email is shown only when ticked, never with the link alone.
    note('the contact link stands alone, no email', !contactText.includes('@'), contactText);
    const links = await menuLinks(page);
    note('the menu holds About', links.includes(`/${league}/about`), links.join(' '));
    note('the menu holds Rules', links.includes(`/${league}/rules`), links.join(' '));

    const about = await page.goto(`${origin}/${league}/about`, limit);
    note('About answers', about?.status() === 200, String(about?.status()));
    const shown = await page.locator('[data-own-text="about"]').innerText(limit);
    note('About shows the script tag as the words typed', shown.includes(attack), shown);
    note(
      'no script of the text runs or is in the page',
      (await page.locator('[data-own-text] script').count()) === 0 &&
        (await page.evaluate(() => window.__attacked)) === undefined,
    );
    note(
      'About keeps its two paragraphs',
      (await page.locator('[data-own-text="about"] p').count()) === 2,
    );
    note('About: no accessibility problem', (await accessibilityProblems(page)).length === 0);
    const rules = await page.goto(`${origin}/${league}/rules`, limit);
    note('Rules answers', rules?.status() === 200, String(rules?.status()));
    note(
      'Rules keeps its line break',
      (await page.locator('[data-own-text="rules"] br').count()) === 1,
    );
    await page.context().close();
  });

  await step('scripts on: About emptied leaves no menu entry and no page', async () => {
    const page = await signedIn(true);
    const answer = await save(page, { about: '', showContactEmail: true });
    note('scripts on: the save is said', answer.saved, answer.text);
    await page.goto(`${origin}/${league}`, limit);
    const links = await menuLinks(page);
    note('the menu has no About', !links.includes(`/${league}/about`), links.join(' '));
    note('the menu still holds Rules', links.includes(`/${league}/rules`), links.join(' '));
    const contactText = (await page.locator('[data-league-contact]').innerText(limit)).trim();
    note('ticked, the contact email is shown', contactText.includes('@'), contactText);
    const about = await page.goto(`${origin}/${league}/about`, limit);
    note('an empty About is not found', about?.status() === 404, String(about?.status()));
    const title = await page.title();
    note('an empty About has no About tab title', !title.includes('About'), title);
    await page.context().close();
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`League site words browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`League site words browser check passed: ${checked.length} checks in a real browser.`);
