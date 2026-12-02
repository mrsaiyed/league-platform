// Step 2.52: Admin → Schedule in a real browser, on the web app's made-up stand-in
// (APP_ENV=test). Nothing leaves this computer. Scripts are switched OFF in the page, to
// show the grid works as plain forms on a phone-sized screen: the made-up owner builds ten
// games by hand across two rounds; a game booked on top of another is flagged at once and
// fixed by moving it to the other court; nothing is on the public schedule until it is
// published; several games move to another round in one save (step 2.237); the grid works
// by keyboard; every field has a name. `--dev` runs `next dev`
// instead of building. `--now=2026-11-15T20:01:00Z` starts the made-up world's clock at
// that moment (LOCAL_NOW, step 2.179), to run the test as if at any hour.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withLoopback } from '../../scripts/web-listen.mjs';
import { answered, sayOnFailure, whatWentWrong } from './web-browser-kit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const app = path.join(root, 'apps/web');
const nextBin = createRequire(path.join(app, 'package.json')).resolve('next/dist/bin/next');
const madeUp = {
  LOG_LEVEL: 'warn',
  EMAIL_FROM: 'hello@example.test',
};
const member = { email: 'member@example.test', password: 'made-up member password' };
const noAccess = /you do not have access/i;

/** On GitHub the Chromium ci.yml installs; here the Edge Windows already has. */
const launch = () => (process.env.CI ? chromium.launch() : chromium.launch({ channel: 'msedge' }));

function start(args, env) {
  let output = '';
  // On the made-up stand-in, on this computer's loopback address only (web-listen.mjs).
  const environment = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ...madeUp, ...env };
  const child = spawn(process.execPath, [nextBin, ...withLoopback(args, environment)], {
    cwd: app,
    env: environment,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (c) => (output += c));
  child.stderr.on('data', (c) => (output += c));
  sayOnFailure(`next ${args[0]}`, child, () => output);
  return { child, output: () => output };
}
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}
async function waitFor(url, server) {
  const until = Date.now() + 90_000;
  while (Date.now() < until) {
    if (server.child.exitCode !== null) throw new Error(`the server stopped:\n${server.output()}`);
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error(`the server did not answer within 90 seconds:\n${server.output()}`);
}

const dev = process.argv.includes('--dev');
const worldNow = process.argv.find((a) => a.startsWith('--now='))?.slice('--now='.length);
const failures = [];
const note = (ok, label) => {
  if (!ok) failures.push(label);
};
let built = true;
if (!dev && !process.argv.includes('--no-build')) {
  const build = start(['build'], { APP_ENV: 'test' });
  built = (await new Promise((r) => build.child.on('exit', r))) === 0;
  if (!built) failures.push('next build failed');
}

if (built) {
  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const server = start(dev ? ['dev', '--port', String(port)] : ['start', '--port', String(port)], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    ...(worldNow === undefined ? {} : { LOCAL_NOW: worldNow }),
  });
  let browser;
  try {
    await waitFor(`${origin}/`, server);
    browser = await launch();
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 375, height: 812 },
    });
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    const address = `${origin}/north-valley/admin/schedule`;
    await page.goto(address);
    note((await page.locator('h1').count()) === 1, 'one level-one heading');
    note((await page.locator('section[data-round]').count()) === 6, 'six rounds are shown');
    const unnamed = await page.$$eval(
      'input:not([type=hidden]), select',
      (els) => els.filter((el) => !el.labels?.[0]?.textContent?.trim()).length,
    );
    note(unnamed === 0, `${unnamed} fields without a label`);
    const narrow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    note(narrow, 'the page scrolls sideways on a phone');

    const round = (n) => page.locator('section[data-round]').nth(n - 1);
    /**
     * Clicks a form's button, waits for the page it leads to, and for that page to say
     * `said` with no answer in its address (step 2.155 part 6: the answer is a one-time
     * notice). Not `waitForURL`: it answers at once when the address showing is the one the
     * click leads to, so the next count would read the page the click is leaving.
     */
    async function submitTo(said, button) {
      await Promise.all([page.waitForNavigation(), button.click()]);
      await answered(page, said);
    }
    /** Adds a game in a round with the form the grid offers. */
    async function addGame(n, home, away, time, court) {
      const add = round(n).locator('details[data-add-game]');
      await add.locator('summary').click();
      await add.locator('select[name=homeTeamId]').selectOption({ label: home });
      await add.locator('select[name=awayTeamId]').selectOption({ label: away });
      await add.locator('input[name=time]').fill(time);
      await add.locator('select[name=place]').selectOption({ label: `Central Gym: ${court}` });
      await submitTo(/Saved to the draft/, add.locator('button[type=submit]'));
    }
    const teams = await page.$$eval(
      'section[data-round] details[data-add-game] select[name=homeTeamId] option',
      (o) => [...new Set(o.map((x) => x.textContent).filter((x) => x && !/Choose/.test(x)))],
    );
    note(teams.length >= 4, `only ${teams.length} teams to choose from`);
    const hour = (i) => `${String(9 + i).padStart(2, '0')}:00`;
    // The season's games already published (one made-up world, step 2.152).
    const published = await page.locator('li[data-game]').count();
    for (let i = 0; i < 6; i += 1) {
      await addGame(
        1,
        teams[(2 * i) % teams.length],
        teams[(2 * i + 1) % teams.length],
        hour(i),
        'Court 1',
      );
    }
    for (let i = 0; i < 4; i += 1) {
      await addGame(
        2,
        teams[(2 * i) % teams.length],
        teams[(2 * i + 1) % teams.length],
        hour(i),
        'Court 1',
      );
    }
    note(
      (await page.locator('li[data-game]').count()) === published + 10,
      'ten games are added to the grid',
    );
    note((await page.locator('[data-clashes] li').count()) === 0, 'no clash yet');

    // A game on top of the 09:00 game of round 1: flagged at once.
    await addGame(1, teams[2], teams[3], '09:00', 'Court 1');
    note((await page.locator('[data-clashes] li').count()) > 0, 'the clash is listed');
    note((await page.locator('li[data-clash=yes]').count()) >= 2, 'the clashing games are marked');
    // Fix it: move one of the two games to Court 2.
    const flagged = page.locator('li[data-clash=yes]').last();
    await flagged.locator('summary').first().click();
    await flagged.locator('select[name=place]').selectOption({ label: 'Central Gym: Court 2' });
    await submitTo(
      /Saved to the draft/,
      flagged.locator('form').first().locator('button[type=submit]').first(),
    );
    note((await page.locator('[data-clashes] li').count()) === 0, 'the clash is gone once fixed');
    note((await page.locator('li[data-clash=yes]').count()) === 0, 'a game is still marked');

    // Rename a round and see it.
    await round(1).locator('details[data-round-edit] > summary').click();
    await round(1)
      .locator('form[data-rename-round] input[name=label]')
      .fill('Week 5, Rivalry Week');
    await submitTo(
      /Saved to the draft/,
      round(1).locator('form[data-rename-round]').locator('button[type=submit]'),
    );
    note(
      (await page.locator('h2', { hasText: 'Rivalry Week' }).count()) === 1,
      'the round was not renamed',
    );

    // "Move several games" (step 2.237), at 390 wide with scripts off: tick three of round
    // 2's games, choose round 3, save once; nothing ticked is refused beside the button, with
    // the round chosen kept.
    await page.setViewportSize({ width: 390, height: 844 });
    const mover = page.locator('section[data-move-games]');
    const openMover = () => mover.locator('details[data-move-games-form] > summary').click();
    const round3 = await round(3).getAttribute('data-round');
    await openMover();
    note(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
      '"Move several games" makes the page scroll sideways at 390 wide',
    );
    await mover.locator('select[name=moveTo]').selectOption(round3 ?? '');
    await submitTo(
      'Tick at least one game to move.',
      mover.locator('button', { hasText: 'Move the games ticked' }),
    );
    note(
      (await mover
        .locator('[data-notice=problem]', { hasText: 'Tick at least one game' })
        .count()) === 1,
      'nothing ticked is not refused beside the button',
    );
    note(
      (await mover.locator('select[name=moveTo]').inputValue()) === round3,
      'the round chosen is not kept after a refusal',
    );
    // Three of round 2's games the form offers (only games still to play can move).
    const round2 = await round(2).getAttribute('data-round');
    const moving = (
      await mover
        .locator(`details[data-move-games-round="${round2}"] input[data-move-game]`)
        .evaluateAll((boxes) => boxes.map((box) => box.getAttribute('value')))
    ).slice(-3);
    note(moving.length === 3, `round 2 offers ${moving.length} games to move, not 3`);
    const inRound3 = await round(3).locator('li[data-game]').count();
    for (const id of moving) {
      const box = mover.locator(`input[data-move-game="${id}"]`);
      await box.evaluate((el) => el.closest('details')?.setAttribute('open', ''));
      await box.check();
    }
    await mover.locator('select[name=moveTo]').selectOption(round3 ?? '');
    await submitTo(
      /Saved to the draft: 3 games moved to/,
      mover.locator('button', { hasText: 'Move the games ticked' }),
    );
    note(
      (await round(3).locator('li[data-game]').count()) === inRound3 + 3,
      'the three games are not in round 3 after one save',
    );
    for (const id of moving) {
      note(
        (await round(3).locator(`li[data-game="${id}"]`).count()) === 1,
        `game ${id} did not move to round 3`,
      );
    }
    note(
      (await mover.locator('input[data-move-game]:checked').count()) === 0,
      'games are still ticked after the save',
    );
    // A refusal with games ticked and a day (fix 1, review L5): the page is made stale by
    // hand, so the save is refused; the games stay ticked and the day stays chosen.
    const stale = (
      await mover
        .locator('input[data-move-game]')
        .evaluateAll((boxes) => boxes.map((box) => box.getAttribute('value')))
    ).slice(0, 2);
    note(stale.length === 2, `the form offers ${stale.length} games to move, not 2`);
    await openMover();
    for (const id of stale) {
      const box = mover.locator(`input[data-move-game="${id}"]`);
      await box.evaluate((el) => el.closest('details')?.setAttribute('open', ''));
      await box.check();
    }
    await mover.locator('input[name=moveDate]').fill('2026-12-24');
    await mover
      .locator('input[name=version]')
      .evaluate((el) => el.setAttribute('value', String(Number(el.getAttribute('value')) + 50)));
    await submitTo(
      'Someone else changed the schedule draft since you opened it.',
      mover.locator('button', { hasText: 'Move the games ticked' }),
    );
    for (const id of stale) {
      note(
        await mover.locator(`input[data-move-game="${id}"]`).isChecked(),
        `game ${id} is not still ticked after a refusal`,
      );
    }
    note(
      (await mover.locator('input[data-move-game]:checked').count()) === 2,
      'other games are ticked after a refusal',
    );
    note(
      (await mover.locator('input[name=moveDate]').inputValue()) === '2026-12-24',
      'the day chosen is not kept after a refusal',
    );
    await page.setViewportSize({ width: 375, height: 812 });

    // Nothing is public yet.
    const publicPage = await context.newPage();
    await publicPage.goto(`${origin}/north-valley/schedule`);
    const before = await publicPage.locator('main').innerText();
    note(!before.includes('Rivalry Week'), 'the draft shows on the public schedule');

    // The keyboard opens a section and moves into its fields.
    await page.goto(address);
    await round(2).locator('details[data-add-game] summary').focus();
    await page.keyboard.press('Enter');
    note(
      (await round(2).locator('details[data-add-game]').getAttribute('open')) !== null,
      'Enter does not open a section',
    );
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement?.tagName);
    note(focused === 'SELECT', `Tab after the section opens lands on ${focused}, not a field`);

    // Publish it: the page then says so.
    await page.goto(address);
    await submitTo(
      'The schedule is published',
      page.locator('button', { hasText: 'Publish this schedule' }),
    );
    note((await page.locator('[data-notice=done]').count()) === 1, 'no word that it was published');
  } catch (error) {
    failures.push(whatWentWrong(error));
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`Schedule grid browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('Schedule grid browser test passed.');
