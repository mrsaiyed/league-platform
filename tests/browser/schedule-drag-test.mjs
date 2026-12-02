// Step 2.173: dragging a game in Admin → Schedule with a mouse on a laptop, in a real browser
// on the web app's made-up stand-in (APP_ENV=test). Nothing leaves this computer. At 1280
// wide a game is dragged to another round and another onto a game to swap them: each is one
// save to the draft (the draft's version goes up by one), and the page then says and flags
// exactly what the same change made with the forms says and flags. At 390 wide and with
// scripts off nothing can be dragged and the forms work as before. Fix 1 (S-280): a second
// drop while the first is on its way is not taken (the first save is held back to prove the
// two met), a game whose form holds typing is not taken and the typing stays, and a game with
// no date yet (drawn so in the page) is not offered a round and is told why. Every save is
// counted by its POST. `--no-build` uses the build already there.
import {
  answered,
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';

const failures = [];
const note = (ok, label) => {
  if (!ok) failures.push(label);
};
const built = process.argv.includes('--no-build') || (await buildNext());
if (!built) failures.push('next build failed');

if (built) {
  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const server = startNext(['start', '--port', String(port)], {
    APP_ENV: 'test',
    PUBLIC_BASE_URL: origin,
  });
  let browser;
  try {
    const address = `${origin}/north-valley/admin/schedule`;
    await waitFor(`${origin}/`, server);
    browser = await launch();
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    // Every form sent is a POST: counted, so a doubled or a stray send is seen.
    let posts = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST') posts += 1;
    });
    // From the admin's home, as a person comes, to Schedule.
    await page.goto(`${origin}/north-valley/admin`);
    await Promise.all([
      page.waitForURL(address),
      page.locator('nav').getByRole('link', { name: 'Schedule', exact: true }).first().click(),
    ]);

    const round = (n) => page.locator('section[data-round]').nth(n - 1);
    const game = (id) => page.locator(`.admin-slots > li[data-game="${id}"]`);
    const version = () =>
      page
        .locator('input[name=version]')
        .first()
        .getAttribute('value')
        .then((v) => Number(v ?? ''));
    const ids = () =>
      page
        .locator('.admin-slots > li[data-game]')
        .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-game')));
    /** Waits until the draft's version is past `was`, then says by how much it went up. */
    async function savedFrom(was) {
      try {
        await page.waitForFunction(
          (v) => Number(document.querySelector('input[name=version]')?.getAttribute('value')) > v,
          was,
          { timeout: 20_000 },
        );
      } catch (error) {
        throw new Error(`no save reached the draft within 20 seconds (${error.message})`);
      }
      return (await version()) - was;
    }
    /** Presses a form's button and waits for the draft to take it, once. */
    async function byForm(button) {
      const was = await version();
      await button.click();
      return savedFrom(was);
    }
    /** Drags a game by its name line with the mouse and drops it on `onto`. */
    async function dragOnly(id, onto) {
      await game(id).locator('.admin-slot-line strong').scrollIntoViewIfNeeded();
      const start = await game(id).locator('.admin-slot-line strong').boundingBox();
      if (start === null) throw new Error(`game ${id} is not on the screen`);
      await page.mouse.move(start.x + 5, start.y + start.height / 2);
      await page.mouse.down();
      await page.mouse.move(start.x + 20, start.y + start.height / 2, { steps: 4 });
      // The page scrolls itself when the mouse nears its edge: aim where the place is now.
      await onto.scrollIntoViewIfNeeded();
      const end = await onto.boundingBox();
      if (end === null) throw new Error('the place to drop on is not on the screen');
      await page.mouse.move(end.x + end.width / 2, end.y + Math.min(end.height / 2, 12), {
        steps: 12,
      });
      await page.mouse.up();
    }
    async function drag(id, onto) {
      const was = await version();
      const before = posts;
      await dragOnly(id, onto);
      const saved = await savedFrom(was);
      return posts - before === 1 ? saved : `${posts - before} posts`;
    }
    /** Waits a second after a drop that must send nothing: a late send would be counted. */
    async function nothingSent(before, label) {
      await page.waitForTimeout(1_000);
      note(posts === before, `${label}: ${posts - before} posts were sent`);
    }
    const hint = () => page.locator('[data-drag-hint]').innerText();
    /** What the grid flags: each game's clash mark, and the list of clashes. */
    const flags = async () => ({
      marks: await page
        .locator('.admin-slots > li[data-game]')
        .evaluateAll((rows) =>
          rows.map((r) => `${r.getAttribute('data-game')}:${r.getAttribute('data-clash')}`),
        ),
      list:
        (await page.locator('[data-clashes]').count()) === 0
          ? 'no list'
          : await page.locator('[data-clashes]').innerText(),
    });
    /** Opens a game's "Edit this game" and fills its round box. */
    async function roundByForm(id, roundId) {
      await unfold(game(id).locator('details').first());
      await game(id).locator('select[name=roundId]').selectOption(roundId);
      return byForm(game(id).locator('button', { hasText: 'Save game' }));
    }
    async function swapByForm(id, otherId) {
      await unfold(game(id).locator('details').first());
      await game(id).locator('select[name=otherGameId]').selectOption(otherId);
      return byForm(game(id).locator('button', { hasText: 'Swap' }));
    }

    /** Opens a fold, whether it was open or not (a save draws the grid again in place). */
    const unfold = (details) => details.evaluate((el) => el.setAttribute('open', ''));
    const hinted = await page
      .locator('[data-drag-hint]')
      .waitFor({ timeout: 15_000 })
      .then(
        () => true,
        () => false,
      );
    note(
      hinted,
      `no word on dragging at 1280 (fine pointer: ${await page.evaluate(
        () => matchMedia('(pointer: fine)').matches,
      )})`,
    );

    // Three games of the draft, added with the forms: G1 in round 1, G2 and G3 in round 2 at
    // the same time on two courts; G1 and G3 share a team.
    const teams = await page.$$eval(
      'section[data-round] details[data-add-game] select[name=homeTeamId] option',
      (o) => [...new Set(o.map((x) => x.textContent).filter((x) => x && !/Choose/.test(x)))],
    );
    note(teams.length >= 5, `only ${teams.length} teams to choose from`);
    async function addGame(n, home, away, court) {
      const before = await ids();
      const add = round(n).locator('details[data-add-game]');
      await unfold(add);
      await add.locator('select[name=homeTeamId]').selectOption({ label: home });
      await add.locator('select[name=awayTeamId]').selectOption({ label: away });
      await add.locator('input[name=time]').fill('07:15');
      await add.locator('select[name=place]').selectOption({ label: `Central Gym: ${court}` });
      await byForm(add.locator('button[type=submit]'));
      const added = (await ids()).filter((id) => !before.includes(id));
      if (added.length !== 1) throw new Error(`${added.length} games were added, not 1`);
      return added[0];
    }
    const g1 = await addGame(1, teams[0], teams[1], 'Court 1');
    const g2 = await addGame(2, teams[2], teams[3], 'Court 1');
    const g3 = await addGame(2, teams[0], teams[4], 'Court 2');
    const round2 = await round(2).getAttribute('data-round');
    const round3 = await round(3).getAttribute('data-round');
    note(
      (await flags()).marks.every((m) => !m.endsWith(':yes')),
      'a clash before any move',
    );

    // 1. G2 dragged to round 3: one save; it asks, as the form does, whether it takes
    // round 3's date (S-54).
    note((await drag(g2, round(3).locator('h2'))) === 1, 'the drag to a round was not one save');
    note((await round(3).locator(`li[data-game="${g2}"]`).count()) === 1, 'G2 is not in round 3');
    await answered(page, 'Move it to');
    const dragSaid = await game(g2).locator('[role=status]').first().innerText();
    const dragFlags = await flags();
    // The same move with the form, from the same place, says and flags the same.
    note((await roundByForm(g2, round2 ?? '')) === 1, 'moving G2 back by form was not one save');
    note((await roundByForm(g2, round3 ?? '')) === 1, 'moving G2 by form was not one save');
    note(
      (await game(g2).locator('[role=status]').first().innerText()) === dragSaid,
      `the drag said "${dragSaid}", not what the form says`,
    );
    note(
      JSON.stringify(await flags()) === JSON.stringify(dragFlags),
      'the drag to a round flags otherwise than the form',
    );
    note((await roundByForm(g2, round2 ?? '')) === 1, 'moving G2 back by form was not one save');

    // 2. G1 dragged onto G2: one save; they trade places, and G1 now clashes with G3.
    note((await drag(g1, game(g2))) === 1, 'the drag onto a game was not one save');
    note((await round(2).locator(`li[data-game="${g1}"]`).count()) === 1, 'G1 is not in round 2');
    note((await round(1).locator(`li[data-game="${g2}"]`).count()) === 1, 'G2 is not in round 1');
    note(
      (await game(g1).getAttribute('data-clash')) === 'yes' &&
        (await game(g3).getAttribute('data-clash')) === 'yes',
      'the swap that makes a clash is not flagged',
    );
    const swapFlags = await flags();
    note((await swapByForm(g1, g2)) === 1, 'swapping back by form was not one save');
    note(
      (await game(g1).getAttribute('data-clash')) === 'no',
      'G1 still clashes after swapping back',
    );
    note((await swapByForm(g1, g2)) === 1, 'swapping by form was not one save');
    note(
      JSON.stringify(await flags()) === JSON.stringify(swapFlags),
      'the drag onto a game flags otherwise than the form',
    );

    // 3. A game dropped on its own round is not sent: the next save is the only one.
    const was = await version();
    const ownPosts = posts;
    await dragOnly(g2, round(1).locator('h2'));
    await nothingSent(ownPosts, 'a drop on its own round');
    note((await round(1).locator(`li[data-game="${g2}"]`).count()) === 1, 'G2 left round 1');
    note((await roundByForm(g3, round3 ?? '')) === 1, 'a drop on its own round was saved too');
    note((await version()) === was + 1, 'a drop on its own round was saved');

    // 6. Two quick drops: G2 to round 2, and while its save is held on its way, G1 to round 3.
    // The second is not taken ("Saving…"), so no false "Someone else changed" (M1).
    const usual = await hint();
    let release = () => {};
    const held = new Promise((done) => {
      release = done;
    });
    let holding = 0;
    await page.route(
      (url) => url.pathname === new URL(address).pathname,
      async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        holding += 1;
        await held;
        return route.continue();
      },
    );
    const raceFrom = await version();
    const racePosts = posts;
    await dragOnly(g2, round(2).locator('h2'));
    await page.waitForFunction(() => document.querySelector('[data-drag-saving]') !== null);
    note((await hint()) === 'Saving…', `while saving the hint says "${await hint()}"`);
    await dragOnly(g1, round(3).locator('h2'));
    // Both sides met: the first save was on its way, unanswered, when the second drop came.
    const met = holding === 1 && (await version()) === raceFrom;
    release();
    note(met, `did not race (held ${holding}, version ${(await version()) - raceFrom} up)`);
    note((await savedFrom(raceFrom)) === 1, 'the first of two quick drops was not one save');
    await page.unroute((url) => url.pathname === new URL(address).pathname);
    await page.waitForFunction((was) => {
      const said = document.querySelector('[data-drag-hint]')?.textContent;
      return said === was && document.querySelector('[data-drag-saving]') === null;
    }, usual);
    await nothingSent(racePosts + 1, 'two quick drops');
    note((await round(2).locator(`li[data-game="${g2}"]`).count()) === 1, 'G2 is not in round 2');
    note((await round(2).locator(`li[data-game="${g1}"]`).count()) === 1, 'G1 moved too');
    note(
      (await page.getByText('Someone else changed').count()) === 0,
      'the second quick drop was answered "Someone else changed"',
    );
    note((await drag(g1, round(3).locator('h2'))) === 1, 'no drag after the answer was drawn');

    // 7. A game whose form holds typing is not taken, and the typing stays (M2, L1).
    await unfold(game(g3).locator('details').first());
    await game(g3).locator('form.admin-slot-form input[name=time]').fill('09:45');
    const typedPosts = posts;
    await dragOnly(g3, round(1).locator('h2'));
    await nothingSent(typedPosts, 'a game holding typing');
    note(/Save or undo your changes/.test(await hint()), `typing: the hint says "${await hint()}"`);
    note(
      (await game(g3).locator('form.admin-slot-form input[name=time]').inputValue()) === '09:45',
      'the typed time was not kept',
    );
    note((await round(3).locator(`li[data-game="${g3}"]`).count()) === 1, 'G3 left round 3');
    await game(g3).locator('form.admin-slot-form input[name=time]').fill('07:15');

    // 8. A game with no date yet is offered no round, and is told why (M3). No screen and
    // no stand-in puts such a game in the grid (LOCAL_UNDATED_GAME's is not on the schedule),
    // so G2's row is drawn here as the server draws one: its date box and saved date empty.
    await game(g2).evaluate((li) => {
      const form = li.querySelector('select[name=roundId]')?.form;
      const date = form?.elements.namedItem('date');
      const slot = form?.elements.namedItem('wasSlot');
      if (!(date instanceof HTMLInputElement) || !(slot instanceof HTMLInputElement)) {
        throw new Error('G2 has no edit form');
      }
      date.defaultValue = '';
      date.value = '';
      const parts = slot.value.split('~');
      parts[1] = '';
      slot.value = parts.join('~');
    });
    const undatedPosts = posts;
    await dragOnly(g2, round(1).locator('h2'));
    await nothingSent(undatedPosts, 'a game with no date');
    note(/fill in "Date"/.test(await hint()), `no date: the hint says "${await hint()}"`);
    note((await round(2).locator(`li[data-game="${g2}"]`).count()) === 1, 'G2 with no date moved');

    // 4. At 390 wide: nothing to drag; the forms work as before.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(address);
    note((await page.locator('[data-drag-hint]').count()) === 0, 'the word on dragging at 390');
    note((await page.locator('[data-drag-games]').count()) === 0, 'dragging is on at 390');
    note((await swapByForm(g1, g2)) === 1, 'the swap form at 390 was not one save');
    note((await round(2).locator(`li[data-game="${g1}"]`).count()) === 1, 'the 390 swap');
    note(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
      'the page scrolls sideways at 390',
    );

    // 5. Scripts off at 1280: nothing to drag; the forms post as before.
    const off = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1280, height: 900 },
    });
    await off.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
    const plain = await off.newPage();
    await plain.goto(address);
    note(
      (await plain.locator('[data-drag-hint]').count()) === 0,
      'the word on dragging, no scripts',
    );
    note((await plain.locator('[draggable]').count()) === 0, 'something draggable with no scripts');
    const row = plain.locator(`.admin-slots > li[data-game="${g1}"]`);
    await row.locator('details > summary').first().click();
    await row.locator('select[name=otherGameId]').selectOption(g2);
    await Promise.all([
      plain.waitForNavigation(),
      row.locator('button', { hasText: 'Swap' }).click(),
    ]);
    await answered(plain, 'Saved to the draft');
    note(
      (await plain.locator(`section[data-round="${round3}"] li[data-game="${g1}"]`).count()) === 1,
      'the swap form with scripts off did not move G1',
    );
  } catch (error) {
    failures.push(whatWentWrong(error));
  } finally {
    await browser?.close();
    server.child.kill();
  }
}

if (failures.length > 0) {
  console.error(`Schedule drag browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('Schedule drag browser test passed.');
