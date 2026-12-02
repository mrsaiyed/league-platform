// Step 2.292: one owner, many leagues. With scripts off, on a laptop, the made-up owner (who
// owns every made-up league) opens North Valley's Teams in the admin, opens "Your leagues" at
// the side, and with one click on "Harbor City League" lands on Harbor City's Teams, marked
// there as the league open. At phone width (390) the menu has only "All your leagues" (fix 5:
// the list is drawn once, at the side), which leads to the account page, which groups the
// leagues by role, owner first, each with its sport and whether it is a draft or published.
// The admin of one
// league only sees no list; a scheduler's list names only the leagues on their own account
// page, never the binned league nor another's. On the web app's made-up stand-in
// (APP_ENV=test); nothing leaves this computer. Builds the app first unless given
// --no-build. Things are found by their own `data-…` marks.
import {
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

let built = true;
if (!process.argv.includes('--no-build')) {
  built = await buildNext();
  if (!built) failures.push('next build failed or took over 10 minutes');
}
const phone = { width: 390, height: 844 };
const laptop = { width: 1280, height: 900 };

if (built) {
  const origin = `http://localhost:${await freePort()}`;
  const port = new URL(origin).port;
  const server = startNext(['start', '--port', port], { APP_ENV: 'test', PUBLIC_BASE_URL: origin });
  let browser;
  let at = 'starting';
  try {
    await waitFor(`${origin}/`, server);
    browser = await launch();
    const as = async (who, viewport = phone) => {
      const context = await browser.newContext({ javaScriptEnabled: false, viewport });
      await context.addCookies([{ name: 'srl_session', value: `local-${who}-token`, url: origin }]);
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      return { context, page };
    };
    const tap = async (page, locator) => Promise.all([page.waitForEvent('load'), locator.click()]);
    const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth);
    // The list is at the side only (fix 5 of step 2.292); the phone's panel has the link.
    const list = (page) => page.locator('.staff-side [data-your-leagues]');
    const unfold = (page) => page.locator('.staff-side [data-your-leagues] summary').click();

    at = 'the owner on a phone';
    const owner = await as('owner');
    await owner.page.goto(`${origin}/north-valley/admin/teams`);
    await owner.page.locator('.staff-menu > summary').click();
    const panelLink = owner.page.locator('.staff-menu-panel [data-all-your-leagues]');
    note('the phone menu has "All your leagues"', (await panelLink.count()) === 1);
    note('the link is shown', await panelLink.isVisible());
    note(
      'the phone menu draws no list of leagues',
      (await owner.page.locator('.staff-menu-panel [data-your-league]').count()) === 0,
    );
    note('no sideways scroll at 390, menu open', (await wide(owner.page)) <= phone.width);
    await tap(owner.page, panelLink);
    note(
      '"All your leagues" opens the account page',
      new URL(owner.page.url()).pathname === '/account',
      owner.page.url(),
    );

    at = 'the account page groups the leagues';
    const groups = await owner.page
      .locator('[data-league-group]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-league-group')));
    note('the owner group comes first', groups[0] === 'owner', JSON.stringify(groups));
    const draft = owner.page.locator(
      '[data-league-group="owner"] [data-my-league="quiet-pines"] [data-league-state="draft"]',
    );
    note('a draft league says it is a draft', (await draft.count()) === 1);
    note('a league shows its sport', (await draft.innerText()).includes('Basketball'));
    const live = owner.page.locator('[data-my-league="harbor-city"] [data-league-state="live"]');
    note('a live league says it is published', (await live.innerText()).includes('Published'));
    note('no sideways scroll at 390 on the account page', (await wide(owner.page)) <= phone.width);
    await owner.context.close();

    at = 'the owner moves between leagues on a laptop';
    const desk = await as('owner', laptop);
    await desk.page.goto(`${origin}/north-valley/admin/teams`);
    // At the side the list is folded behind its own "Your leagues" button (fix 2), so the
    // areas keep the side's height: closed at first, one click opens it.
    const fold = desk.page.locator('.staff-side [data-your-leagues] details');
    note('at the side the list starts folded', (await fold.getAttribute('open')) === null);
    await unfold(desk.page);
    const here = list(desk.page).locator('[aria-current="true"]');
    note('the league open is marked', (await here.innerText()).includes('North Valley League'));
    note('the league open is no link', (await here.evaluate((el) => el.tagName)) === 'SPAN');
    const side = list(desk.page).locator('a[data-your-league]', {
      hasText: 'Harbor City League',
    });
    note('Harbor City is in the list', (await side.count()) === 1);
    const names = await list(desk.page).locator('[data-your-league]').allInnerTexts();
    note('the binned league is never named', !names.some((n) => n.includes('Binned League')));
    note(
      'the list is drawn once in the page',
      (await desk.page.locator('[data-your-leagues]').count()) === 1,
    );
    await tap(desk.page, side);
    note(
      "one click at the side lands on Harbor City's Teams",
      new URL(desk.page.url()).pathname === '/harbor-city/admin/teams',
      desk.page.url(),
    );
    await unfold(desk.page);
    note(
      'Harbor City is now the league marked',
      (await list(desk.page).locator('[aria-current="true"]').innerText()).includes(
        'Harbor City League',
      ),
    );
    await desk.context.close();

    at = 'the admin of one league';
    const one = await as('other-admin');
    await one.page.goto(`${origin}/still-waters/admin`);
    note('the admin frame is drawn', (await one.page.locator('.staff-menu').count()) === 1);
    note(
      'a person with one league sees no list',
      (await one.page.locator('[data-your-leagues], [data-your-leagues-link]').count()) === 0,
    );
    await one.context.close();

    at = 'a scheduler';
    const scheduler = await as('scheduler');
    await scheduler.page.goto(`${origin}/account`);
    const own = await scheduler.page
      .locator('[data-my-league] > a.ui-button:first-child')
      .allInnerTexts();
    await scheduler.page.goto(`${origin}/north-valley/admin/schedule`);
    // Nothing of a league they hold no role in anywhere in the page, drawn or in its data
    // (the look of 2.292, finding 5).
    const whole = await scheduler.page.content();
    note(
      "the scheduler's page carries no league of another's, drawn or in its data",
      !/Harbor City|Still Waters|Old Meadow/.test(whole),
    );
    const listed = await scheduler.page
      .locator('.staff-side [data-your-leagues] [data-your-league]')
      .allInnerTexts();
    note(
      "the scheduler's list names only leagues of their own account page",
      listed.every((name) => own.some((o) => name.startsWith(o))),
      JSON.stringify({ listed, own }),
    );
    // The scheduler holds a role in North Valley and Quiet Pines only: Harbor City, Still
    // Waters and the rest are leagues of the same server where they hold none.
    note(
      "the scheduler's list is their two leagues, and no other",
      listed.length === 2 &&
        listed[0]?.startsWith('North Valley League') === true &&
        listed[1] === 'Quiet Pines League',
      JSON.stringify(listed),
    );
    note(
      "the scheduler's list never names another's league",
      !listed.some((name) => /Harbor City|Still Waters|Old Meadow|Binned/.test(name)),
      JSON.stringify(listed),
    );
    const pines = scheduler.page.locator('.staff-side [data-your-leagues] a[data-your-league]');
    note(
      "Quiet Pines opens the scheduler's same area there",
      (await pines.getAttribute('href')) === '/quiet-pines/admin/schedule',
      String(await pines.getAttribute('href')),
    );
    await scheduler.context.close();

    // A long name of one word (review of 2.292, L7b). The stand-in's league names are fixed
    // (a rename saved in League settings does not reach them), so Harbor City's entry is given
    // a 60-letter name in the drawn page, and the side must wrap it inside itself.
    at = 'a long league name at the side';
    const long = 'Harborcityyouthbasketballandsoccerassociationspringleaguezzz';
    const renamer = await as('owner', laptop);
    await renamer.page.goto(`${origin}/north-valley/admin/teams`);
    await unfold(renamer.page);
    const harborEntry = list(renamer.page).locator('a[data-your-league]', {
      hasText: 'Harbor City League',
    });
    await harborEntry.evaluate((a, name) => {
      a.textContent = name;
    }, long);
    const longEntry = list(renamer.page).locator('a[data-your-league]', { hasText: long });
    note('the long name is in the list', (await longEntry.count()) === 1);
    const facts = await list(renamer.page).locator('[data-your-league-facts]').allInnerTexts();
    note(
      'each league has its sport under its name, and a draft says so',
      facts.length === (await list(renamer.page).locator('li').count()) &&
        facts.every((line) => line.includes('Basketball')) &&
        facts.some((line) => line.includes('Draft')),
      JSON.stringify(facts),
    );
    const fits = await list(renamer.page).evaluate((nav, name) => {
      const side = nav.closest('.staff-side');
      const entry = [...nav.querySelectorAll('a[data-your-league]')].find((a) =>
        a.textContent?.includes(name),
      );
      return {
        nav: nav.scrollWidth - nav.clientWidth,
        side: side === null ? 'none' : Math.round(side.getBoundingClientRect().right),
        right: entry === undefined ? 'none' : Math.round(entry.getBoundingClientRect().right),
      };
    }, long);
    note(
      'the long name wraps inside the side',
      fits.nav <= 0 &&
        typeof fits.side === 'number' &&
        typeof fits.right === 'number' &&
        fits.right <= fits.side,
      JSON.stringify(fits),
    );
    note('no sideways scroll with the long name', (await wide(renamer.page)) <= laptop.width);
    await renamer.context.close();
  } catch (error) {
    failures.push(`${at}: ${whatWentWrong(error)}`);
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`your-leagues: ${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`your-leagues: ${checked.length} checks passed.`);
