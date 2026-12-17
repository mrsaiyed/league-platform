// Step 2.129 part 1: the season picker at the top of every screen of the admin. With scripts
// on, choosing a season shows it at once, with no "Show" button to tap; the menu then
// carries the chosen season on to the next screen, whose picker has it. With scripts off
// the "Show" button sends it, and the page's other choices in its address are kept. In a
// real browser at phone width (390), on the web app's made-up stand-in (APP_ENV=test);
// nothing leaves this computer. Builds the app first unless given --no-build; --dev runs
// `next dev`. Things are found by their own `data-…` marks.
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

const dev = process.argv.includes('--dev');
let built = true;
if (!dev && !process.argv.includes('--no-build')) {
  built = await buildNext();
  if (!built) failures.push('next build failed or took over 10 minutes');
}
const screen = { width: 390, height: 844 };

if (built) {
  const origin = `http://localhost:${await freePort()}`;
  const port = new URL(origin).port;
  const server = startNext(dev ? ['dev', '--port', port] : ['start', '--port', port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
  });
  let browser;
  let at = 'starting';
  try {
    await waitFor(`${origin}/`, server);
    browser = await launch();
    for (const scripts of [true, false]) {
      const context = await browser.newContext({ javaScriptEnabled: scripts, viewport: screen });
      await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
      const page = await context.newPage();
      page.setDefaultTimeout(dev ? 120_000 : 60_000);
      const how = scripts ? 'scripts on' : 'scripts off';

      at = `${how}: the picker on Schedule`;
      await page.goto(`${origin}/north-valley/admin/schedule`);
      const picker = page.locator('[data-admin-season] form');
      note(`${how}: Schedule has the admin's season picker`, (await picker.count()) === 1);
      if (scripts) {
        // The page hydrates before the picker can send itself.
        await page.waitForFunction(() =>
          document.querySelector('[data-admin-season] form')?.hasAttribute('data-at-once'),
        );
      }
      const show = picker.locator('button[type="submit"]');
      note(
        `${how}: its "Show" button is ${scripts ? 'put away' : 'there'}`,
        (await show.isVisible()) === !scripts,
      );
      const select = picker.locator('select[name="season"]');
      if (scripts) {
        await Promise.all([
          page.waitForURL(/season=winter-2027/),
          select.selectOption('winter-2027'),
        ]);
      } else {
        await select.selectOption('winter-2027');
        await Promise.all([page.waitForEvent('load'), show.click()]);
      }
      note(`${how}: the chosen season is shown`, /season=winter-2027/.test(page.url()), page.url());
      note(
        `${how}: the picker has it`,
        (await page.locator('[data-admin-season] select').inputValue()) === 'winter-2027',
      );

      at = `${how}: the menu carries it on`;
      const games = page.locator('.staff-nav a[href*="/admin/games"]').first();
      note(
        `${how}: the menu's Games link carries the season`,
        /season=winter-2027/.test((await games.getAttribute('href')) ?? ''),
      );
      await page.goto(`${origin}/north-valley/admin/season?section=season&season=winter-2027`);
      note(
        `${how}: Season settings' picker has it too`,
        (await page.locator('[data-admin-season] select').inputValue()) === 'winter-2027',
      );
      note(
        `${how}: and keeps the open section`,
        (await page.locator('[data-admin-season] input[name="section"]').getAttribute('value')) ===
          'season',
      );
      // T-1143 (step 2.363): a Season setting saved with `season=` comes back with it.
      at = `${how}: a Season setting saved at ?season=winter-2027`;
      const setting = page
        .locator('form[data-form="setting"]')
        .filter({ has: page.locator('input[type="hidden"][name="season"][value="winter-2027"]') })
        .first();
      note(`${how}: a Season setting's form sends the season`, (await setting.count()) === 1);
      await Promise.all([
        page.waitForURL((url) => url.searchParams.has('said') || url.hash !== ''),
        setting.locator('button[type="submit"]:not([name])').click(),
      ]);
      note(
        `${how}: the saved setting comes back on ?season=winter-2027`,
        new URL(page.url()).searchParams.get('season') === 'winter-2027',
        page.url(),
      );
      note(
        `${how}: and the picker still has it after the save`,
        (await page.locator('[data-admin-season] select').inputValue()) === 'winter-2027',
      );
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      note(`${how}: nothing scrolls sideways at 390`, wide <= 0, `${wide}px`);
      at = `${how}: a team's page shows the team's own season`;
      // Teams works on the season the address asks (Spring 2026, step 2.293, T-928); a
      // team's page shows its own season in the picker and the menu, whatever its own
      // address says (T-871): here a Spring team opened at ?season=fall-2026.
      await page.goto(`${origin}/north-valley/admin/teams?season=spring-2026&said=x`);
      await Promise.all([
        page.waitForEvent('load'),
        page.locator('main [data-team-row] a[href*="/admin/teams/"]').first().click(),
      ]);
      await page.goto(`${page.url().split('?')[0]}?season=fall-2026`);
      note(
        `${how}: the team's picker shows its season`,
        (await page.locator('[data-admin-season] select').inputValue()) === 'spring-2026',
        page.url(),
      );
      note(
        `${how}: the team's menu carries its season`,
        /season=spring-2026/.test(
          (await page.locator('.staff-nav a[href*="/admin/games"]').first().getAttribute('href')) ??
            '',
        ),
      );
      note(
        `${how}: the team's picker sends a choice to Teams`,
        /\/admin\/teams$/.test(
          (await page.locator('[data-admin-season] form').getAttribute('action')) ?? '',
        ),
      );
      await page.goto(`${origin}/north-valley/admin/season?section=season&said=x`);
      note(
        `${how}: the picker does not carry a one-time "said" on`,
        (await page.locator('[data-admin-season] input[name="said"]').count()) === 0,
      );
      if (!scripts) {
        // The add-team form adds to the season it was drawn for (step 2.293 fix 1), not the
        // current one: Winter 2027 (a draft) asked while Fall 2026 is current. Spring 2026
        // is completed (O-12), so it draws no form to add with.
        at = `${how}: a team added at ?season=winter-2027 lands in Winter, not Fall`;
        const added = `Winter Wrens ${Date.now().toString(36)}`;
        await page.goto(`${origin}/north-valley/admin/teams?season=winter-2027`);
        await page.locator('#add-team input[name="name"]').fill(added);
        await Promise.all([
          page.waitForEvent('load'),
          page.locator('#add-team').getByRole('button', { name: 'Add team' }).click(),
        ]);
        await page.goto(`${origin}/north-valley/admin/teams?season=winter-2027`);
        note(
          `${how}: the team added is in Winter 2027`,
          (await page.getByRole('link', { name: added }).count()) === 1,
        );
        await page.goto(`${origin}/north-valley/admin/teams?season=fall-2026`);
        note(
          `${how}: the team added is not in Fall 2026, the current season`,
          (await page.getByRole('link', { name: added }).count()) === 0 &&
            (await page.locator('main [data-team-row] a[href*="/admin/teams/"]').count()) > 0,
        );
      }
      await context.close();
    }
  } catch (error) {
    failures.push(`${at}: ${whatWentWrong(error)}`);
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`admin-season-picker: ${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`admin-season-picker: ${checked.length} checks passed.`);
