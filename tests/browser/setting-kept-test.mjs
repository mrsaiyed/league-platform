// Step 2.155 part 4: a League settings form of one setting answers where it was tapped, in
// a real browser at phone width, on the web app's made-up stand-in (APP_ENV=test). Nothing
// leaves this computer. With scripts on and with scripts off:
// - a number past the setting's limit (the browser's own check set aside, as an old
//   browser would) is refused: the number is still in its box, the box is marked, and the
//   sentence beside the buttons names the setting;
// - put right and saved, "Saved: <the setting>." stands beside it, once: a reload says
//   nothing old; "Go back to the default" says so beside it, and the pill says the default;
// - saved in a second tab meanwhile, a save in the first is refused with what was typed
//   kept, "Someone else changed the league…" and "Saved now: …" beside the box.
// - step 2.169's review: "Leaders for fouls and turnovers" switched on and saved draws the
//   Fouls card on the statistics page; switched off again, the card is gone and the fouls
//   column stays.
// `--no-build` serves the build already here.
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  settingAnswer,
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
const limit = { timeout: 10_000 };

async function journey(browser, origin, scripts) {
  const how = scripts ? 'scripts on' : 'scripts off';
  // A setting of its own for each journey, so the two never meet.
  const key = scripts ? 'statistics.minimumGamesToRank' : 'games.scorekeeperReopenMinutes';
  // The setting's short name (T-419), and each sentence checked whole.
  const named = scripts ? 'Games needed to be ranked' : 'How long a scorekeeper may reopen a game';
  const section = `section[data-setting="${key}"]`;
  // Each setting has its own page (step 2.267, T-822).
  const row = scripts ? 'minimum-games' : 'reopen-minutes';
  const settings = `${origin}/north-valley/admin/settings?section=scoring&setting=${row}`;
  const context = await browser.newContext({ javaScriptEnabled: scripts, viewport: phone });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  try {
    await page.goto(settings);
    const form = page.locator(`${section} form`);
    const box = form.locator('input[name=value]');
    // An old browser does not check the limits: the server must.
    await form.evaluate((element) => {
      element.noValidate = true;
    });
    await box.fill('5000');
    await form.getByRole('button', { name: 'Save' }).click(limit);
    const problem = page.locator(`${section} [data-problem="setting"]`);
    await problem.waitFor(limit);
    note(`${how}: the number past the limit is kept`, (await box.inputValue(limit)) === '5000');
    note(`${how}: the box is marked`, (await box.getAttribute('aria-invalid', limit)) === 'true');
    const why = (await problem.innerText(limit)).trim();
    note(
      `${how}: the sentence names the setting and says why`,
      why ===
        `${named}: That value is not allowed for this setting. Check what it accepts and try again.`,
      why,
    );
    note(`${how}: nothing is said as saved`, (await page.locator('[data-said]').count()) === 0);
    if (scripts) {
      note(
        `${how}: the focus is on the marked box`,
        await box.evaluate((element) => element === document.activeElement),
      );
    }
    note(
      `${how}: no accessibility fault in the refused form`,
      (await accessibilityProblems(page)).length === 0,
      (await accessibilityProblems(page)).join('; '),
    );

    // A second refusal in a row, reading as the first: still told from it (its own mark).
    const firstMark = await problem.getAttribute('data-answer', limit);
    await form.evaluate((element) => {
      element.noValidate = true;
    });
    await box.fill('6000');
    const again = await settingAnswer(page, section, form.getByRole('button', { name: 'Save' }));
    note(
      `${how}: a second refusal in a row is its own answer`,
      !again.saved && again.text === why && (await box.inputValue(limit)) === '6000',
      again.text,
    );
    note(
      `${how}: the second refusal carries a mark of its own`,
      !scripts || (await problem.getAttribute('data-answer', limit)) !== firstMark,
    );

    await box.fill('4');
    await form.getByRole('button', { name: 'Save' }).click(limit);
    // A save comes back to the section, scripts on or off (T-822, S-242): its row says it.
    const rowSaid = `li[data-row="${row}"] [data-said="saved"]`;
    const said = page.locator(rowSaid);
    await said.waitFor(limit);
    note(
      `${how}: "Saved" names the setting`,
      (await said.innerText(limit)).trim() === `Saved: ${named}.`,
    );
    note(`${how}: said once`, (await page.locator('[data-said]').count()) === 1);
    if (scripts) {
      // The pressed Save is gone with its page: the focus is in the saved row (review M1).
      await page.waitForFunction(
        (where) => document.querySelector(where)?.contains(document.activeElement) === true,
        `li[data-row="${row}"]`,
        limit,
      );
      note(
        `${how}: the focus is in the saved row`,
        await page.evaluate(
          (where) => document.querySelector(where)?.contains(document.activeElement) === true,
          `li[data-row="${row}"]`,
        ),
      );
    }
    note(
      `${how}: the row shows the saved number`,
      (await page.locator(`li[data-row="${row}"] .settings-row-value`).innerText(limit)) === '4',
    );
    note(`${how}: the refusal is gone`, (await page.locator('[data-problem]').count()) === 0);
    await page.goto(settings);
    note(`${how}: the box shows the saved number`, (await box.inputValue(limit)) === '4');
    note(
      `${how}: a reload says nothing old`,
      (await page.locator('[data-said]').count()) === 0 &&
        (await page.locator(`${section}`).textContent(limit)).includes('You have changed this.'),
    );

    // Saved meanwhile in a second tab: this tab's save keeps what was typed.
    const other = await context.newPage();
    await other.goto(settings);
    await other.locator(`${section} input[name=value]`).fill('7');
    await other.locator(`${section} form`).getByRole('button', { name: 'Save' }).click(limit);
    await other.locator(rowSaid).waitFor(limit);
    await other.close();
    await box.fill('9');
    await form.getByRole('button', { name: 'Save' }).click(limit);
    await problem.waitFor(limit);
    const changed = (await problem.innerText(limit)).trim();
    note(
      `${how}: a change made meanwhile is said as the screen shows it`,
      changed.startsWith('Someone else changed the league since you opened this page'),
      changed,
    );
    note(`${how}: what was typed is kept`, (await box.inputValue(limit)) === '9');
    const now = page.locator(`${section} [data-saved-now="value"]`);
    note(
      `${how}: "Saved now" stands beside the box`,
      (await now.count()) === 1 && (await now.innerText(limit)).includes('7'),
    );

    // Going back to the default, said beside it.
    await form.getByRole('button', { name: 'Go back to how every league starts' }).click(limit);
    await said.waitFor(limit);
    note(
      `${how}: going back to the default is said on its row`,
      (await said.innerText(limit)).trim() === `${named} is back to its default.`,
    );
    await page.goto(settings);
    note(
      `${how}: the pill is gone: back to the default`,
      ((text) =>
        text.includes('We start every league on:') && !text.includes('You have changed this.'))(
        await page.locator(section).textContent(limit),
      ),
    );
  } finally {
    await context.close();
  }
}

/** Step 2.169: the fouls leaders switch, saved on the settings screen, reaches the statistics page. */
async function foulsSwitch(browser, origin, scripts) {
  const how = scripts ? 'scripts on' : 'scripts off';
  const section = 'section[data-setting="statistics.leadersForFoulsAndTurnovers"]';
  const settings = `${origin}/north-valley/admin/settings?section=scoring&setting=fouls-leaders`;
  const context = await browser.newContext({ javaScriptEnabled: scripts, viewport: phone });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const leadersText = async () => {
    await page.goto(`${origin}/north-valley/stats`);
    const leaders = page.locator('.stats-leaders');
    await leaders.waitFor(limit);
    return {
      leaders: await leaders.innerText(limit),
      // The tables' headings say each statistic's short name and, for a reader, its full one.
      fouls: await page.evaluate(
        () =>
          [...document.querySelectorAll('table th')].filter((th) =>
            /\bfouls\b/iu.test(th.textContent ?? ''),
          ).length,
      ),
    };
  };
  const save = async (value) => {
    await page.goto(settings);
    const form = page.locator(`${section} form`);
    await form.locator(`input[name=value][value="${value}"]`).check(limit);
    await form.getByRole('button', { name: 'Save' }).click(limit);
    await page.locator('li[data-row="fouls-leaders"] [data-said="saved"]').waitFor(limit);
  };
  try {
    const before = await leadersText();
    note(`${how}: no Fouls card while the switch is off`, !/fouls/iu.test(before.leaders));
    await save('true');
    const on = await leadersText();
    note(`${how}: the Fouls card once it is switched on`, /fouls/iu.test(on.leaders), on.leaders);
    await save('false');
    const off = await leadersText();
    note(`${how}: no Fouls card once it is off again`, !/fouls/iu.test(off.leaders), off.leaders);
    note(`${how}: the fouls column stays in the tables`, off.fouls > 0);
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
    for (const scripts of [true, false]) {
      try {
        await journey(browser, origin, scripts);
        await foulsSwitch(browser, origin, scripts);
      } catch (error) {
        failures.push(`scripts ${scripts ? 'on' : 'off'}: ${whatWentWrong(error)}`);
      }
    }
  } catch (error) {
    failures.push(`starting: ${whatWentWrong(error)}`);
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`Setting-kept browser test failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Setting-kept browser test passed: ${checked.length} checks in a real browser.`);
