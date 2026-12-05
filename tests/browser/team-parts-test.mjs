// A team's page in parts (step 2.184), on a phone, with scripts on and off: the page opens
// on its roster, a short row at the top reaches the details, who sees the numbers and the
// removal, each drawn on its own; "Add a player" is its own part, reached by the head's add
// button, and an add's answer stays there, naming the player, so twelve are entered in one
// go (S-330); a roster of twelve is at most three screens long; a roster
// line is one line with "Edit", which opens that player's own form; a number changed there
// lands the owner back on that line, the answer naming the player; no team's page lists the
// league's people; and a scheduler and a scorekeeper are refused People as they are Teams.
// Made-up data only: the web app's stand-in (APP_ENV=test).
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  openRosterLine,
  openTeamPart,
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
const twelve = ['Ada', 'Bea', 'Cal', 'Dev', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jon', 'Kit', 'Lou'];

/** On the screen as it stands, without scrolling. */
const onScreen = async (locator) => {
  const box = await locator.boundingBox();
  return box !== null && box.y >= 0 && box.y + box.height <= phone.height;
};

async function journey(browser, origin, scripts) {
  const how = scripts ? 'scripts on' : 'scripts off';
  const context = await browser.newContext({ javaScriptEnabled: scripts, viewport: phone });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const send = async (button) => {
    if (scripts) return button.click();
    return Promise.all([page.waitForEvent('load'), button.click()]);
  };
  try {
    // A new team of twelve, each a new person with a number.
    const teamName = scripts ? 'Parts On' : 'Parts Off';
    const family = scripts ? 'Partson' : 'Partsoff';
    await page.goto(`${origin}/north-valley/admin/teams`);
    const create = page.locator('form[data-form=create-team]');
    await create.locator('input[name=name]').fill(teamName);
    await Promise.all([
      page.waitForURL(/\/north-valley\/admin\/teams\/[0-9a-f-]{36}/),
      create.getByRole('button', { name: 'Add team' }).click(),
    ]);
    const teamAddress = page.url().split(/[?#]/)[0];
    // The head's add button leads to "Add a player", its own part, with no roster in it.
    note(
      `${how}: the roster part holds no add form`,
      (await page
        .locator('main form[data-form=new-player], main form[data-form=from-list]')
        .count()) === 0,
    );
    await send(page.locator('main a[data-kind=main]', { hasText: 'Add someone to this team' }));
    await page.locator('main [data-team-part=add][aria-current=page]').waitFor();
    const newPlayer = page.locator('form[data-form=new-player]');
    note(
      `${how}: "Add a player" holds both ways to add, and not the roster`,
      (await newPlayer.count()) === 1 &&
        (await page.locator('main form[data-form=from-list]').count()) === 1 &&
        (await page.locator('main ol.admin-roster').count()) === 0,
    );
    const stayed = [];
    for (const [n, first] of twelve.entries()) {
      await newPlayer.locator('input[name=firstName]').fill(first);
      await newPlayer.locator('input[name=lastName]').fill(family);
      await newPlayer.locator('input[name=jerseyNumber]').fill(String(n + 1));
      await send(
        newPlayer.getByRole('button', { name: 'Add the person and put them on the roster' }),
      );
      // Said in "Add a player", naming the player, with the next one's boxes ready.
      const said = page.locator('main [data-team-add] [data-said-added] [role=status]', {
        hasText: `Saved: ${first} ${family} was added to ${teamName}.`,
      });
      await said.waitFor({ timeout: 30_000 });
      if (
        new URL(page.url()).searchParams.get('part') !== 'add' ||
        !(await onScreen(said)) ||
        (await newPlayer.locator('input[name=firstName]').inputValue()) !== '' ||
        !(await onScreen(newPlayer.locator('input[name=firstName]')))
      ) {
        stayed.push(`${first}: ${page.url()}`);
      }
    }
    note(
      `${how}: each add's answer stays in "Add a player", on the screen, the boxes empty`,
      stayed.length === 0,
      stayed.join('; '),
    );

    await page.goto(teamAddress);
    const roster = page.locator('main ol.admin-roster > li');
    note(
      `${how}: the roster holds twelve`,
      (await roster.count()) === 12,
      String(await roster.count()),
    );
    note(
      `${how}: the page opens on its roster`,
      (await page.locator('main [data-team-part=roster][aria-current=page]').count()) === 1,
    );
    const high = await page.evaluate(() => document.documentElement.scrollHeight);
    note(
      `${how}: a roster of twelve is at most three screens long`,
      high <= 3 * phone.height,
      `${high}`,
    );
    note(
      `${how}: each roster line is one line, with no form until "Edit"`,
      (await page.locator('main ol.admin-roster form').count()) === 0 &&
        (await page.locator('main ol.admin-roster [data-edit-entry]').count()) === 12,
    );
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    note(`${how}: no sideways scrolling`, wide <= phone.width, String(wide));
    note(
      `${how}: no team's page lists the league's people`,
      (await page.getByRole('button', { name: 'Remove from the league list' }).count()) === 0,
    );
    const found = await accessibilityProblems(page);
    note(`${how}: accessibility of the roster`, found.length === 0, String(found));
    if (scripts) {
      await page.screenshot({ path: '.local/team-parts-roster-390.png', fullPage: true });
    }

    // One player's number, changed through "Edit": back on that line, the answer naming them.
    const who = `Gus ${family}`;
    const line = await openRosterLine(page, who);
    note(
      `${how}: "Edit" opens that player's own form, and only theirs`,
      (await line.locator('form[data-form=roster-entry]').count()) === 1 &&
        (await page.locator('main ol.admin-roster form[data-form=roster-entry]').count()) === 1 &&
        (await line.getByRole('button', { name: 'Mark as left the team' }).count()) === 1,
    );
    await line.locator('input[name=jerseyNumber]').fill('70');
    await send(line.getByRole('button', { name: 'Save number and role' }));
    const said = page
      .locator('main ol.admin-roster > li', { hasText: who })
      .locator('[role=status]', {
        hasText: `Saved: the number and role of ${who}.`,
      });
    await said.waitFor({ timeout: 15_000 });
    note(`${how}: the answer, naming the player, is on the screen`, await onScreen(said));
    const savedLine = page.locator('main ol.admin-roster > li', { hasText: who });
    note(
      `${how}: the line shows the new number, closed again`,
      (await savedLine.locator('[data-roster-number]').innerText()) === '#70' &&
        (await savedLine.getAttribute('data-editing')) === null,
    );
    note(
      `${how}: the person is still on the roster, not sent to the top`,
      new URL(page.url()).searchParams.get('part') === null &&
        (await page.locator('main [data-team-part=roster][aria-current=page]').count()) === 1,
      page.url(),
    );

    // Each other part on its own, reached by the row at the top.
    for (const [part, form] of [
      ['details', 'team-details'],
      ['numbers', 'team-stats'],
    ]) {
      await openTeamPart(page, part);
      note(
        `${how}: "${part}" shows its own form and not the roster`,
        (await page.locator(`main form[data-form=${form}]`).count()) === 1 &&
          (await page.locator('main ol.admin-roster').count()) === 0,
      );
    }
    await openTeamPart(page, 'remove');
    note(
      `${how}: "Remove this team" is its own part, with its tick`,
      (await page.locator('main #remove-team input[name=confirm]').count()) === 1 &&
        (await page.locator('main form').count()) === 1,
    );

    // The roster part measured again with 13 and 20 players (scripts on): said, not judged.
    if (scripts) {
      const heights = [];
      for (const [n, first] of ['Mo', 'Ned', 'Oz', 'Pia', 'Quin', 'Rae', 'Sol', 'Tam'].entries()) {
        await openTeamPart(page, 'add');
        await newPlayer.locator('input[name=firstName]').fill(first);
        await newPlayer.locator('input[name=lastName]').fill(family);
        await newPlayer.locator('input[name=jerseyNumber]').fill(String(n + 13));
        await send(
          newPlayer.getByRole('button', { name: 'Add the person and put them on the roster' }),
        );
        await page
          .locator('main [data-said-added] [role=status]', { hasText: `${first} ${family}` })
          .waitFor({ timeout: 30_000 });
        if (n === 0 || n === 7) {
          await page.goto(teamAddress);
          heights.push(
            `${await roster.count()} players ${await page.evaluate(() => document.documentElement.scrollHeight)} px`,
          );
        }
      }
      const wider = await page.evaluate(() => document.documentElement.scrollWidth);
      note(
        `${how}: a roster of twenty has no sideways scrolling`,
        wider <= phone.width,
        String(wider),
      );
      console.log(`Roster part at 390 wide: ${heights.join(', ')}.`);
    }
  } finally {
    await context.close();
  }
}

/** A scheduler and a scorekeeper: refused People as they are Teams. */
async function refusedRoles(origin) {
  for (const token of ['local-scheduler-token', 'local-scorekeeper-token']) {
    const status = async (area) =>
      (
        await fetch(`${origin}/north-valley/admin/${area}`, {
          headers: { cookie: `srl_session=${token}` },
          redirect: 'manual',
        })
      ).status;
    const [teams, people] = [await status('teams'), await status('people')];
    note(
      `${token}: refused People as on Teams`,
      teams !== 200 && people === teams,
      `${teams} ${people}`,
    );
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
    for (const scripts of [true, false]) {
      try {
        await journey(browser, origin, scripts);
      } catch (error) {
        failures.push(`scripts ${scripts ? 'on' : 'off'}: ${whatWentWrong(error)}`);
      }
    }
    await refusedRoles(origin);
  } catch (error) {
    failures.push(`starting: ${whatWentWrong(error)}`);
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`Team-parts browser test failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Team-parts browser test passed: ${checked.length} checks in a real browser.`);
