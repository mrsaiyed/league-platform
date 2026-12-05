// Step 2.170 (2.106 audit M10, L11): in a real browser at phone width, on the web app's
// made-up stand-in (APP_ENV=test). Nothing leaves this computer.
// - "Add team" with only a name typed and red picked, nothing else touched: the team is
//   added and red shows beside it in the list (its color is no longer dropped because a
//   "Use the league's own colors" tick came ticked);
// - a second "Lions" (the made-up world has one) is refused, on the name box, with
//   "Another team this season is already called Lions.";
// - a jersey number of 123 is refused beside its box with its rule, 0 to 99 or 00, and
//   the 123 typed is kept as typed (the box no longer cuts it to 12 without a word).
// Step 2.272: a made-up logo (a maroon shield on white, drawn here as a PNG) chosen on the
// "Add team" form gets its color offered from its own pixels in the browser; that color is
// saved, and the team's public page wears it (a bar over its head and its name in it). A
// team added with no color wears the league's. Pictures at 390 and 1280 go to the lane's
// `.local/` (TEAM_COLOR_PICTURES names the folder), never committed.
// Fix 1: an SVG logo (a black shield, as many teams' logos are) gives its color too, and
// that black team's emblem on its page shows at 3 to 1 on the dark design's page.
// `--no-build` serves the build already here.
import { deflateSync } from 'node:zlib';
import {
  accessibilityProblems,
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
  worldAtNoon,
  openTeamPart,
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

// A PNG of `side` pixels square: white, with a maroon square in the middle half.
const maroon = '#7a1020';
function logoPng(side) {
  const crc = (bytes) => {
    let c = ~0;
    for (const byte of bytes) {
      c ^= byte;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side, 0);
  head.writeUInt32BE(side, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = [];
  for (let y = 0; y < side; y++) {
    const row = [0];
    for (let x = 0; x < side; x++) {
      const inside = x >= side / 4 && x < (side * 3) / 4 && y >= side / 4 && y < (side * 3) / 4;
      row.push(...(inside ? [0x7a, 0x10, 0x20] : [255, 255, 255]));
    }
    rows.push(Buffer.from(row));
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// An SVG logo: a black shield on a see-through ground, with no size of its own.
const blackSvg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 70">' +
    '<path d="M30 2 L58 12 L54 48 L30 68 L6 48 L2 12 Z" fill="#000000"/></svg>',
);

async function addTeam(page, origin, teamName, logo) {
  await page.goto(`${origin}/north-valley/admin/teams`);
  const form = page.locator('form[data-form=create-team]');
  await form.locator('input[name=name]').fill(teamName);
  if (logo) {
    const box = form.locator('[data-color-from-logo=color] input[type=file]');
    await box.setInputFiles(
      logo === 'svg'
        ? { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: blackSvg }
        : { name: 'logo.png', mimeType: 'image/png', buffer: logoPng(64) },
    );
    await form.locator('[data-logo-said=offered]').waitFor();
    const offered = await form.locator('input[name=color]').inputValue();
    if (logo === 'svg') {
      note('an SVG logo offers its own color', offered === '#000000', offered);
      await Promise.all([
        page.waitForURL(newTeamPage),
        form.getByRole('button', { name: 'Add team' }).click(),
      ]);
      return;
    }
    note('the logo offers its own color', offered === maroon, offered);
    note(
      'the offered color chooses "This color"',
      await form.locator('input[name=useOwnColors][value=no]').isChecked(),
    );
    const found = await accessibilityProblems(page);
    note(
      'the form with its logo box passes the accessibility checks',
      found.length === 0,
      String(found),
    );
  }
  await Promise.all([
    page.waitForURL(newTeamPage),
    form.getByRole('button', { name: 'Add team' }).click(),
  ]);
}

async function wears(browser, origin) {
  const pictures = process.env.TEAM_COLOR_PICTURES;
  const context = await browser.newContext({ viewport: phone });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  try {
    await addTeam(page, origin, 'Maroons', true);
    await addTeam(page, origin, 'Plainfolk', false);
    await addTeam(page, origin, 'Nightfall', 'svg');
    await page.goto(`${origin}/north-valley/teams/nightfall`);
    // A black team on the dark design: its large emblem's line is the fitted color with a
    // little of the page's text in it, and shows at 3 to 1 on the page (T-828).
    const emblem = await page.locator('header.ui-page-head .ui-emblem').evaluate((svg) => {
      const rgb = (text) =>
        text.startsWith('color(srgb')
          ? (text.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => Number(v) * 255)
          : (text.match(/\d+/g) ?? []).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const ground = rgb(getComputedStyle(document.body).backgroundColor);
      const line = rgb(getComputedStyle(svg).color);
      const [p, q] = [lum(line), lum(ground)].sort((m, n) => n - m);
      return { line, ground, ratio: (p + 0.05) / (q + 0.05) };
    });
    note("a black team's emblem shows on the dark page", emblem.ratio >= 3, JSON.stringify(emblem));
    await page.goto(`${origin}/north-valley/teams/maroons`);
    const head = page.locator('header.ui-page-head');
    note('the team page wears its own color', (await head.getAttribute('data-band')) === 'team');
    // The north-valley stand-in has a dark design, so a deep maroon is lifted until it
    // shows and reads there: the bar keeps 3 to 1 on the page, the name 4.5 to 1.
    const seen = await head.evaluate((h) => {
      const rgb = (text) => (text.match(/\d+/g) ?? []).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const ratio = (x, y) => {
        const [p, q] = [lum(x), lum(y)].sort((m, n) => n - m);
        return (p + 0.05) / (q + 0.05);
      };
      const ground = rgb(getComputedStyle(document.body).backgroundColor);
      const fill = rgb(getComputedStyle(h).borderTopColor);
      const ink = rgb(getComputedStyle(h.querySelector('h1')).color);
      return { fill, ink, bar: ratio(fill, ground), name: ratio(ink, ground) };
    });
    const detail = JSON.stringify(seen);
    note('its bar shows on the page', seen.bar >= 3, detail);
    note('its name reads on the page', seen.name >= 4.5, detail);
    note(
      'both are still the maroon, only lifted',
      [seen.fill, seen.ink].every(([r, g, b]) => r > g + 40 && r > b + 40),
      detail,
    );
    if (pictures)
      await page.screenshot({ path: `${pictures}/team-color-390.png`, fullPage: false });
    await page.setViewportSize({ width: 1280, height: 800 });
    if (pictures)
      await page.screenshot({ path: `${pictures}/team-color-1280.png`, fullPage: false });
    await page.goto(`${origin}/north-valley/teams/plainfolk`);
    const plain = page.locator('header.ui-page-head');
    note(
      'a team with no color wears the league color',
      (await plain.getAttribute('data-band')) === 'league' &&
        !((await plain.getAttribute('style')) ?? '').includes('--band-fill'),
    );
    const plainInk = await plain.locator('h1').evaluate((h) => {
      const banded = getComputedStyle(h).color;
      h.closest('header')?.removeAttribute('data-band');
      return [banded, getComputedStyle(h).color];
    });
    note(
      "its name keeps the page's own title color",
      plainInk[0] === plainInk[1],
      plainInk.join(' '),
    );
  } finally {
    await context.close();
  }
}

// Scripts off (fix 1): the logo box is not drawn, and a color typed by hand still saves and
// is worn on the team's page.
async function scriptsOff(browser, origin) {
  const context = await browser.newContext({ viewport: phone, javaScriptEnabled: false });
  await context.addCookies([{ name: 'srl_session', value: 'local-owner-token', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  try {
    await page.goto(`${origin}/north-valley/admin/teams`);
    const form = page.locator('form[data-form=create-team]');
    note('scripts off: no logo box', (await form.locator('[data-color-from-logo]').count()) === 0);
    await form.locator('input[name=name]').fill('Handpicked');
    await form.locator('input[name=color]').fill('#ffffff');
    await form.locator('input[name=useOwnColors][value=no]').check();
    await Promise.all([
      page.waitForURL(/\/north-valley\/admin\/teams\/[0-9a-f-]{36}(#[a-z-]+)?$/),
      form.getByRole('button', { name: 'Add team' }).click(),
    ]);
    await page.goto(`${origin}/north-valley/teams/handpicked`);
    note(
      'scripts off: the white typed by hand is saved and worn',
      (await page.locator('header.ui-page-head').getAttribute('data-band')) === 'team',
    );
  } finally {
    await context.close();
  }
}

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
    await openTeamPart(page, 'add');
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
      (await page.locator('ol.admin-roster > li', { hasText: 'Okafor' }).count()) === 0 &&
        (await openTeamPart(page, 'roster'),
        (await page.locator('ol.admin-roster > li', { hasText: 'Okafor' }).count()) === 0),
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
      await wears(browser, origin);
      await scriptsOff(browser, origin);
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
