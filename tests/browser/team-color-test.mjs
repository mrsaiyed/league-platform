// Step 2.170 (2.106 audit M10, L11): in a real browser at phone width, on the web app's
// made-up stand-in (APP_ENV=test). Nothing leaves this computer.
// - "Add team" with only a name typed and red picked, nothing else touched: the team is
//   added and red shows beside it in the list (its color is no longer dropped because a
//   "Use the league's own colors" tick came ticked);
// - a second "Lions" (the made-up world has one) is refused, on the name box, with
//   "Another team this season is already called Lions.";
// - a jersey number of 123 is refused beside its box with its rule, 0 to 99 or 00, and
//   the 123 typed is kept as typed (the box no longer cuts it to 12 without a word).
// `--no-build` serves the build already here.
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
  worldAtNoon,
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
const red = '#ff0000';
const name = 'Redwings';
const newTeamPage = /\/north-valley\/admin\/teams\/[0-9a-f-]{36}$/;
const taken = 'Another team this season is already called Lions.';
const jerseyRule = 'A jersey number is a whole number from 0 to 99, or 00.';

async function journey(browser, origin) {
  const context = await browser.newContext({ viewport: phone });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  try {
    await page.goto(`${origin}/north-valley/admin/teams`);
    const form = page.locator('form[data-form=create-team]');
    note(
      'a new team starts with "No team color" chosen',
      await form.locator('input[name=useOwnColors][value=yes]').isChecked(),
    );
    await form.locator('input[name=name]').fill(name);
    await form.locator('input[name=color]').fill(red);
    note(
      'picking a color chooses "This color"',
      await form.locator('input[name=useOwnColors][value=no]').isChecked(),
    );
    const found = await accessibilityProblems(page);
    note(
      'the form with its color choice passes the accessibility checks',
      found.length === 0,
      String(found),
    );
    await Promise.all([
      page.waitForURL(newTeamPage),
      form.getByRole('button', { name: 'Add team' }).click(),
    ]);
    const teamPage = new URL(page.url()).pathname;

    await page.goto(`${origin}/north-valley/admin/teams`);
    const row = page.locator('[data-team-row]', {
      has: page.locator('.staff-row-link', { hasText: name }),
    });
    note('the new team is in the list once', (await row.count()) === 1);
    const style =
      (await row.first().locator('[data-kind=team]').first().getAttribute('style')) ?? '';
    note('red shows beside it in the list', style.toLowerCase().includes(red), style);

    const again = page.locator('form[data-form=create-team]');
    await again.locator('input[name=name]').fill('Lions');
    await again.getByRole('button', { name: 'Add team' }).click();
    const problem = again.locator('[data-problem=create-team]');
    await problem.waitFor();
    const said = (await problem.innerText()).trim();
    note('a second Lions is refused with its sentence', said === taken, said);
    note(
      'the name box is the one marked',
      (await again.locator('input[name=name]').getAttribute('aria-invalid')) === 'true',
    );

    await page.goto(`${origin}${teamPage}`);
    const player = page.locator('form[data-form=new-player]');
    await player.locator('input[name=firstName]').fill('Rowan');
    await player.locator('input[name=lastName]').fill('Okafor');
    await player.locator('input[name=jerseyNumber]').fill('123');
    await player.getByRole('button', { name: 'Add the person and put them on the roster' }).click();
    const numberProblem = player.locator('[data-problem]');
    await numberProblem.first().waitFor();
    const numberSaid = (await numberProblem.first().innerText()).trim();
    note(
      'a jersey number of 123 is refused with its rule',
      numberSaid.includes(jerseyRule),
      numberSaid,
    );
    note(
      'the refusal does not say only "not valid"',
      !numberSaid.includes('not valid'),
      numberSaid,
    );
    note(
      'the 123 typed is kept as typed',
      (await player.locator('input[name=jerseyNumber]').inputValue()) === '123',
    );
    note(
      'nobody was added',
      (await page.locator('ol.admin-roster > li', { hasText: 'Okafor' }).count()) === 0,
    );
  } finally {
    await context.close();
  }
}

if (built) {
  const origin = `http://localhost:${await freePort()}`;
  const server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    LOCAL_NOW: worldAtNoon(),
  });
  let browser;
  try {
    await waitFor(`${origin}/`, server);
    browser = await launch();
    try {
      await journey(browser, origin);
    } catch (error) {
      failures.push(whatWentWrong(error));
    }
  } catch (error) {
    failures.push(`starting: ${whatWentWrong(error)}`);
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`Team-color browser test failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Team-color browser test passed: ${checked.length} checks in a real browser.`);
