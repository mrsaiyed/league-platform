// Step 2.342 in a real browser, at 390 wide: a tracked game brought over as the tracker's
// transfer brings one (its away side kept as a team, its plays naming stand-ins who are no
// one; LOCAL_SIDE_AS_TEAM, stand-in-world-side-as-team.ts) is reopened from the scoring
// screen, a stand-in is picked from the away side's tiles and given a basket, and the
// scoreboard and the stand-in's own line show it. The made-up world only; `--no-build`
// uses the build already there.
import { court, league, leagueId, owner, trackerPath } from './tracker-driver.mjs';
import { buildNext, freePort, launch, startNext, waitFor } from './web-browser-kit.mjs';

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
    failures.push(`${name}: ${String(error?.message ?? error).split('\n')[0]}`);
  }
};

// The game and the stand-ins stand-in-world-side-as-team.ts makes: fixed ids.
const game = '0a0d0a7e-0000-4000-8000-000000000342';
const standIns = [1, 2, 3, 4, 5].map((n) => `0a0d0a7e-0000-4000-8000-00000034200${n}`);
const [first, second] = standIns;

let built = true;
if (!process.argv.includes('--no-build')) {
  await step('building the web app', async () => {
    built = await buildNext();
    if (!built) throw new Error('next build failed or took over 10 minutes');
  });
}

if (built) {
  const origin = `http://localhost:${await freePort()}`;
  const server = startNext(['start', '--port', new URL(origin).port], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
    LOCAL_SIDE_AS_TEAM: league,
  });
  const browser = await launch();
  try {
    await waitFor(`${origin}/`, server);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addCookies([{ ...owner, url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}${trackerPath(game)}`);
    const c = court(page);
    await c.open();
    const tileOf = (id) => c.root.locator(`[data-teams] [data-side="away"][data-player="${id}"]`);

    await step('the brought-over game reopens from the scoring screen', async () => {
      await c.finalButton('reopen').click();
      await c.reopenAsk.waitFor();
      await c.reopenAsk.locator('[data-reopen-mistake]').click();
      await c.answer('yes').click();
      await c.pad.locator('[data-rest]').waitFor();
      note('reopened: the score is the one brought over', (await c.score()).away === 3);
    });

    await step('the away side offers its stand-ins, each with a place for a name', async () => {
      await tileOf(first).waitFor();
      const shown = [];
      for (const id of standIns) shown.push((await tileOf(id).innerText()).replace(/\s+/g, ' '));
      note(
        'every stand-in has a tile on the away side, and the first reads "Player 1"',
        shown.length === 5 && shown[0].includes('Player 1') && shown[1].includes('Player 2'),
        shown.join(' | '),
      );
      // Listed by the rosters read as players of the away team, not drawn as players the
      // device has no list for (`data-unlisted`, "Not listed n"), as before step 2.342.
      let unlisted = 0;
      for (const id of standIns) {
        if ((await tileOf(id).getAttribute('data-unlisted')) !== null) unlisted += 1;
      }
      note(
        'every stand-in is a listed player of the away team, none "Not listed"',
        unlisted === 0 && !shown.some((text) => /not listed|not on this/i.test(text)),
        `${unlisted} unlisted: ${shown.join(' | ')}`,
      );
      note(
        'the first stand-in keeps the 3 points it had',
        (await tileOf(first).locator('[data-points]').getAttribute('data-points')) === '3',
      );
    });

    await step(
      'a stand-in picked is given a basket: the scoreboard and its line show it',
      async () => {
        const options = c.pad.locator(`[data-options="${second}"]`);
        if (!(await options.isVisible())) await tileOf(second).click();
        await c.recorded(() => options.locator('[data-act="p2"]').click());
        note('the away score is 5', (await c.score()).away === 5, JSON.stringify(await c.score()));
        note(
          "the stand-in's line has its 2 points",
          (await tileOf(second).locator('[data-points]').getAttribute('data-points')) === '2',
        );
      },
    );

    await step('the basket reaches the league: the state the scorer loads holds it', async () => {
      // Asked again until the device has sent it, for 20 seconds at most.
      const address = `${origin}/api/v1/leagues/${leagueId}/games/${game}/state`;
      let held = false;
      let status = 0;
      for (let tries = 0; tries < 40 && !held; tries += 1) {
        const reply = await page.request.get(address);
        status = reply.status();
        held = reply.ok() && (await reply.text()).split(second).length > 2;
        if (!held) await page.waitForTimeout(500);
      }
      note('the league holds the stand-in’s basket as well as its line-up', held, String(status));
    });
    note('no page error', errors.length === 0, errors.join('; '));
    await context.close();
  } finally {
    await browser.close();
    server.child.kill();
  }
}

console.log(`reopened-stand-ins: ${checked.length} checked, ${failures.length} failed`);
for (const failure of failures) console.log(`FAIL ${failure}`);
process.exit(failures.length === 0 ? 0 : 1);
