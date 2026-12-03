// Step 2.314: Edit site's Design panel, in a real browser at 390 wide, on the made-up
// database (every name invented, T-201), in the made-up Lakeside league (published in crest):
// - scripts off: Design beside the page picker opens the panel: the starting designs as
//   swatch buttons, light or dark, a color box for every color (background included), the
//   two fonts, corners and cards; it fits 390 wide and passes the accessibility checks;
// - scripts off: text the page's own color on its background is refused with a plain message
//   naming the pair, what was typed kept, nothing saved, the mirror and the public page as
//   they were (S-318);
// - scripts off: a new background is saved to the draft and the mirror draws it at once; a
//   signed-out visitor still sees the old background until Publish, then the new one;
// - scripts on: choosing another starting design saves it to the draft and the mirror
//   draws its background;
// - the league's scorekeeper cannot open Edit site or its Design panel.
// Builds the app first unless given --no-build. Pictures go to `.local/` (never committed).
import fs from 'node:fs';
import {
  accessibilityProblems,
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
const picture = (name) => `.local/2.314-${name}.png`;
const slug = 'lakeside';
// Crest's page and text (packages/contracts, site-design.ts), the design Lakeside is in.
const crestBackground = '#170e13';
const newBackground = '#0a2a1a';
// One step off crest's page: cream text cannot be told from it, nor this from the page.
const unreadableText = '#201418';
fs.mkdirSync('.local', { recursive: true });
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
    PUBLIC_BASE_URL: origin,
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server);
    browser = await launch();
  });
}
const home = `${origin}/${slug}`;
const designPanel = `${origin}/${slug}/admin/site?page=home&design=open`;
const wideness = (page) => page.evaluate(() => document.documentElement.scrollWidth);
/** The page background a visitor's page is drawn in (the design's own variable). */
const pageBackground = (page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-background').trim(),
  );
/** The background the mirror is drawn in, as the browser worked it out, in #rrggbb. */
const mirrorBackground = (page) =>
  page.locator('.edit-site-drawn-design').evaluate((el) => {
    const parts = getComputedStyle(el).backgroundColor.match(/\d+/g) ?? [];
    return `#${parts
      .slice(0, 3)
      .map((v) => Number(v).toString(16).padStart(2, '0'))
      .join('')}`;
  });
const states = new Map();
/** A signed-in person's context at phone width, through "Be a made-up person". */
async function as(who, javaScriptEnabled = true) {
  if (!states.has(who)) {
    const context = await browser.newContext({ viewport: phone });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    await page.goto(`${origin}/signin/made-up-people`);
    await Promise.all([
      page.waitForURL((url) => url.pathname !== '/signin/made-up-people'),
      page.getByRole('button', { name: `Open Lakeside Hoops League as ${who}` }).click(),
    ]);
    if (new URL(page.url()).pathname === '/signup/password') {
      await page.getByLabel('Password').fill('a made-up chosen password');
      await Promise.all([
        page.waitForURL((url) => url.pathname !== '/signup/password'),
        page.getByRole('button', { name: 'Save and sign in' }).click(),
      ]);
      await answerNameScreen(page, 'Made-up', who.split(' ')[1] ?? 'Person');
    }
    states.set(who, await context.storageState());
    await context.close();
  }
  const context = await browser.newContext({
    viewport: phone,
    javaScriptEnabled,
    storageState: states.get(who),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return { context, page };
}
/** Presses a button and waits for its form's answer: the POST, then the page sent back. */
async function press(page, button) {
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === 'POST'),
    button.click(),
  ]);
  await page.waitForLoadState('load');
  return page.locator('[data-said]').getAttribute('data-said');
}
/** Whether the page comes to hold `test` within ten seconds (false, never a pass, if not). */
async function shows(page, test, arg) {
  try {
    await page.waitForFunction(test, arg, { timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}
async function visitorBackground() {
  const context = await browser.newContext({ viewport: phone });
  try {
    const page = await context.newPage();
    const answer = await page.goto(home);
    note('a visitor opens the home', answer?.status() === 200, String(answer?.status()));
    return await pageBackground(page);
  } finally {
    await context.close();
  }
}
const save = (page) => press(page, page.getByRole('button', { name: 'Save the design' }));

if (browser) {
  await step('scripts off: the Design panel, an unreadable pair, a new background', async () => {
    const { context, page } = await as('Ola Lakeside', false);
    try {
      await page.goto(`${origin}/${slug}/admin/site?page=home`);
      note(
        'Design is beside the page picker',
        (await page.locator('nav.edit-site-pages a.edit-site-design-link').innerText()) ===
          'Design',
      );
      await page.locator('nav.edit-site-pages a.edit-site-design-link').click();
      await page.waitForLoadState('load');
      const panel = page.locator('aside.edit-site-design');
      note('the link opens the Design panel', (await panel.count()) === 1);
      note(
        'every starting design, as a swatch button',
        (await panel.locator('button[data-starting] [data-swatch]').count()) === 6,
      );
      note(
        'the starting design in use is marked',
        (await panel.locator('button[data-starting="crest"]').getAttribute('aria-pressed')) ===
          'true',
      );
      note(
        'light or dark',
        (await panel.locator('input[type="radio"][name="base"]').count()) === 2,
      );
      for (const color of ['background', 'panel', 'text', 'primary', 'accent', 'highlight']) {
        note(
          `a color box for ${color}`,
          (await panel.locator(`input[type="color"][name="color-${color}"]`).count()) === 1,
        );
      }
      note(
        'the background box holds the page color',
        (await panel.locator('[name="color-background"]').inputValue()) === crestBackground,
      );
      for (const name of ['font-heading', 'font-body', 'corners', 'cards']) {
        note(`a list for ${name}`, (await panel.locator(`select[name="${name}"]`).count()) === 1);
      }
      note(
        'the mirror is in the published design',
        (await mirrorBackground(page)) === crestBackground,
      );
      note('fits 390 wide', (await wideness(page)) <= 390, String(await wideness(page)));
      const problems = await accessibilityProblems(page);
      note('accessibility', problems.length === 0, problems.join('; '));
      await page.screenshot({ path: picture('panel'), fullPage: true });

      // An unreadable pair is refused, said plainly, what was typed kept, nothing saved.
      await panel.locator('[name="color-text"]').fill(unreadableText);
      note('an unreadable text color is refused', (await save(page)) === 'unreadable');
      const said = await page.locator('[data-said]').innerText();
      note(
        'the refusal names the pair in plain words',
        said.includes('the text on the page background is too hard to read') &&
          said.includes('4.5 to 1') &&
          /the nearest that reads is #[0-9a-f]{6}\./.test(said),
        said,
      );
      note(
        'what was typed is kept',
        (await page.locator('aside.edit-site-design [name="color-text"]').inputValue()) ===
          unreadableText,
      );
      note(
        'nothing saved: the mirror as it was',
        (await mirrorBackground(page)) === crestBackground,
      );
      note('the public page as it was', (await visitorBackground()) === crestBackground);

      // A new background: saved to the draft, drawn in the mirror at once, not yet public.
      await page.goto(designPanel);
      await page.locator('aside.edit-site-design [name="color-background"]').fill(newBackground);
      note('the new background is saved to the draft', (await save(page)) === 'saved');
      note(
        'the mirror draws it at once',
        (await mirrorBackground(page)) === newBackground,
        await mirrorBackground(page),
      );
      note(
        'the panel shows the draft',
        (await page.locator('aside.edit-site-design [name="color-background"]').inputValue()) ===
          newBackground,
      );
      await page.screenshot({ path: picture('saved'), fullPage: true });
      note(
        'a visitor still sees the old background',
        (await visitorBackground()) === crestBackground,
      );
      note(
        'Publish',
        (await press(page, page.getByRole('button', { name: 'Publish' }))) === 'published',
      );
      note(
        'after Publish a visitor sees the new background',
        (await visitorBackground()) === newBackground,
      );
    } finally {
      await context.close();
    }
  });

  await step('scripts on: another starting design', async () => {
    const { context, page } = await as('Ola Lakeside');
    try {
      await page.goto(designPanel);
      const button = page.locator('aside.edit-site-design button[data-starting="clean-court"]');
      note('choosing a starting design is saved', (await press(page, button)) === 'saved');
      note(
        'it is marked as the one in use',
        await shows(
          page,
          () =>
            document
              .querySelector('button[data-starting="clean-court"]')
              ?.getAttribute('aria-pressed') === 'true',
        ),
      );
      const drawn = await page
        .locator('.edit-site-drawn-design')
        .getAttribute('data-design-background');
      note(
        'the mirror draws its background',
        drawn !== newBackground && (await mirrorBackground(page)) === drawn,
        String(drawn),
      );
    } finally {
      await context.close();
    }
  });

  await step('the scorekeeper cannot open it', async () => {
    const { context, page } = await as('Sky Scorer', false);
    try {
      const answer = await page.goto(designPanel);
      note('the scorekeeper is refused', answer?.status() === 403, String(answer?.status()));
      note(
        'no Design panel and no design form for the scorekeeper',
        (await page.locator('aside.edit-site-design, input[name="color-background"]').count()) ===
          0,
      );
    } finally {
      await context.close();
    }
  });
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Edit site's Design panel browser check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `Edit site's Design panel browser check passed: ${checked.length} checks in a real browser.`,
);
