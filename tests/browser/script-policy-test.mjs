// Step 2.98 (T-79, record 081): the script policy in a real browser, against the web app on its
// made-up stand-in (APP_ENV=test). Nothing leaves this computer; every league, game and person
// is made up. Builds the app first unless given --no-build (npm run test:web:browser builds it
// once in web-exit-test.mjs).
//
// - Every page a visitor, an owner and a scorekeeper open runs with the policy: the browser
//   reports no script, frame or plugin it refused, and the page's own scripts ran (React took
//   the page over, and Next.js's inline page data was read), so the nonce is on all of them.
// - A script put into a page any other way does not run, and the browser says it refused it:
//   an inline <script> added to the page, an inline event handler, and a script from another
//   site, as an injected name or post would try.
// - Step 2.235 (T-983, T-984, the area 5 lead's review of step 2.98): the six pieces of markup
//   that review added to the sign-in page, added here in a test-only way (the page's DOM, after
//   it loaded), each seen stopped or named as still open, as record 081 says: a button's
//   `formaction` and a plain form posting elsewhere (refused by form-action, and nothing
//   arrives at the other address), another site's stylesheet and picture (refused), an
//   `<iframe srcdoc>` (its text draws, but its script and its form are refused like the page's),
//   and two still open by name: `<meta refresh>` (no browser offers a policy for it) and a style
//   written into the page (inline styles stay allowed, T-984).
// - A form's post that our own address redirects elsewhere is refused too (Chrome checks every
//   redirect against form-action), which is why the sign-in service's and Google's origins are
//   named where Google is set up; one redirected to our own address goes through.
// - "Continue with Google" with scripts off, on the local stand-in: the post, its redirect to
//   our return address and back to the sign-in page all go through, with nothing refused.
// - The answer to every page names the policy with a nonce of its own, and HTTPS for a year.
import { createServer } from 'node:http';
import {
  buildNext,
  freePort,
  launch,
  startNext,
  waitFor,
  whatWentWrong,
} from './web-browser-kit.mjs';

const failures = [];
/** What the policy leaves open, by name (record 081): printed, never a failure. */
const stillOpen = [];
const checked = [];
const note = (label, ok, detail = '') => {
  checked.push(label);
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};
const step = async (name, run) => {
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${whatWentWrong(error)}`);
  }
};

// The made-up game under way (stand-in-world-seed.ts) and the made-up people's cookies
// (stand-in-ports.ts).
const liveGame = '01900000-0000-7000-8000-006a00000002';
const owner = 'local-owner-token';
const keeper = 'local-scorekeeper-token';

/** [who, address]: the pages opened, each with the policy on. */
const pages = [
  [null, '/'],
  [null, '/find'],
  [null, '/north-valley'],
  [null, '/north-valley/schedule'],
  [null, '/north-valley/standings'],
  [null, '/north-valley/stats'],
  [null, '/north-valley/teams'],
  [null, `/north-valley/games/${liveGame}`],
  [null, '/signin'],
  [null, '/signup'],
  [null, '/signin/forgot'],
  [null, '/nobody-has-this'],
  [owner, '/account'],
  [owner, '/north-valley/admin'],
  [owner, '/north-valley/admin/games'],
  [owner, '/north-valley/admin/schedule'],
  [owner, '/north-valley/admin/settings'],
  // Step 2.235: Edit site's preview (its own style block) and the teams' logos.
  [owner, '/north-valley/admin/site'],
  [owner, '/north-valley/admin/teams'],
  // The review of step 2.235: pages the walk did not open under default-src 'self' (sponsors'
  // logos, the schedule import and its template, the export, people, a person's own page).
  [null, '/north-valley/sponsors'],
  [null, '/north-valley/about'],
  [owner, '/north-valley/my'],
  [owner, '/north-valley/admin/schedule/import'],
  [owner, '/north-valley/admin/settings/export'],
  [owner, '/north-valley/admin/people'],
  [owner, '/north-valley/admin/games/scorekeepers'],
  [keeper, `/north-valley/score/${liveGame}`],
];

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
    PUBLIC_BASE_URL: origin,
    // "Continue with Google" drawn, so its post is tried with scripts off (step 2.235).
    GOOGLE_SIGN_IN: 'on',
  });
  await step('starting the server and the browser', async () => {
    await waitFor(`${origin}/`, server, [
      { address: '/north-valley' },
      { address: `/north-valley/score/${liveGame}`, cookie: `srl_session=${keeper}` },
    ]);
    browser = await launch();
  });
}

/**
 * Before any of the page's own scripts: every refusal the browser reports for this page is
 * written down (the securitypolicyviolation event), so the test can read them.
 */
function listenForRefusals() {
  window.__refused = [];
  document.addEventListener('securitypolicyviolation', (event) => {
    window.__refused.push(`${event.effectiveDirective} ${event.blockedURI || 'inline'}`);
  });
}

/** A context for `who` (a session cookie, or a visitor), listening for refusals. */
async function contextFor(who) {
  const context = await browser.newContext();
  if (who !== null) await context.addCookies([{ name: 'srl_session', value: who, url: origin }]);
  await context.addInitScript(listenForRefusals);
  return context;
}

/** Whether React has taken the page over: its own key on the page's elements. */
const reactRan = (page) =>
  page.evaluate(() =>
    [...document.body.querySelectorAll('*')].some((element) =>
      Object.keys(element).some((key) => key.startsWith('__reactFiber')),
    ),
  );

/** How long a loaded page's own scripts get to run: they run at once when the nonce is right. */
const scriptsWait = 5_000;

const nonceShape = /'nonce-([A-Za-z0-9+/]{24})'/;

if (browser) {
  const seen = new Set();
  for (const [who, address] of pages) {
    await step(`opening ${address}`, async () => {
      const context = await contextFor(who);
      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      const logged = [];
      page.on('console', (message) => {
        if (/content security policy/i.test(message.text())) logged.push(message.text());
      });
      try {
        const answer = await page.goto(origin + address);
        await page.waitForLoadState('load');
        await page.waitForFunction(() => document.readyState === 'complete');
        const policy = (await answer?.headerValue('content-security-policy')) ?? '';
        const nonce = nonceShape.exec(policy)?.[1];
        note(`${address}: the policy carries a nonce`, nonce !== undefined, policy);
        note(`${address}: a nonce of its own`, nonce !== undefined && !seen.has(nonce));
        seen.add(nonce);
        note(
          `${address}: HTTPS for a year`,
          (await answer?.headerValue('strict-transport-security')) ===
            'max-age=31536000; includeSubDomains',
        );
        // React's own scripts ran (from our address, with the nonce), and so did Next.js's
        // inline page data (inline, with the nonce). The page has loaded by now, so its
        // scripts get 5 seconds, not the 30 a page's arrival gets: with a broken nonce the
        // test fails in under 2 minutes, not 9 (the 2.98 review, C4).
        // A timeout here is said in plain words, naming the page, not as Playwright's own
        // "waitForFunction: Timeout exceeded"; any other error is thrown as it is.
        const scriptsRan = await page
          .waitForFunction(
            () =>
              Array.isArray(self.__next_f) &&
              [...document.body.querySelectorAll('*')].some((element) =>
                Object.keys(element).some((key) => key.startsWith('__reactFiber')),
              ),
            undefined,
            { timeout: scriptsWait },
          )
          .then(
            () => true,
            (error) => {
              if (error?.name === 'TimeoutError') return false;
              throw error;
            },
          );
        note(
          `${address}: the page's scripts ran within ${scriptsWait / 1000} seconds`,
          scriptsRan,
          `NO: this page's scripts did not run within ${scriptsWait / 1000} seconds: the browser refused them, or the nonce on them is not the header's`,
        );
        note(`${address}: the page's own scripts ran`, await reactRan(page));
        const refused = await page.evaluate(() => window.__refused);
        note(
          `${address}: the browser refused nothing`,
          refused.length === 0 && logged.length === 0,
          [...refused, ...logged].join('; '),
        );
      } finally {
        await context.close();
      }
    });
  }

  await step('a script put into a page any other way does not run', async () => {
    const context = await contextFor(null);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    try {
      await page.goto(`${origin}/north-valley`);
      await page.waitForFunction(() => Array.isArray(self.__next_f), undefined, {
        timeout: scriptsWait,
      });
      const outcome = await page.evaluate(async () => {
        // As an injected name or post would try: an inline script, an inline handler, and
        // a script from another site (an address nothing answers, so nothing could load).
        const inline = document.createElement('script');
        inline.textContent = 'window.__inlineRan = true;';
        document.body.append(inline);
        const handler = document.createElement('div');
        handler.setAttribute('onclick', 'window.__handlerRan = true;');
        document.body.append(handler);
        handler.click();
        const away = document.createElement('script');
        away.src = 'https://scripts.example.test/steal.js';
        document.body.append(away);
        await new Promise((resolve) => setTimeout(resolve, 500));
        return {
          inlineRan: window.__inlineRan === true,
          handlerRan: window.__handlerRan === true,
          refused: window.__refused,
        };
      });
      note('an inline script added to the page does not run', !outcome.inlineRan);
      note('an inline event handler does not run', !outcome.handlerRan);
      note(
        'the browser says it refused the inline script and the handler',
        outcome.refused.filter((r) => r.startsWith('script-src-elem inline')).length >= 1 &&
          outcome.refused.some((r) => r.startsWith('script-src-attr inline')),
        outcome.refused.join('; '),
      );
      note(
        'the browser refused the script from another site',
        outcome.refused.some((r) => r.includes('scripts.example.test')),
        outcome.refused.join('; '),
      );
    } finally {
      await context.close();
    }
  });
  // Another site, on this computer: it counts what reaches it, so "refused" is seen from
  // both sides (the browser's report, and nothing arriving).
  const reached = [];
  const elsewhere = createServer((request, response) => {
    reached.push(`${request.method} ${request.url}`);
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<p>elsewhere</p>');
  });
  const elsewherePort = await freePort();
  await new Promise((resolve) => elsewhere.listen(elsewherePort, '127.0.0.1', resolve));
  const away = `http://127.0.0.1:${elsewherePort}`;

  /** The sign-in page, loaded, for a visitor listening for refusals. */
  async function signInPage(options = {}) {
    reached.length = 0;
    const context = await contextFor(null);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    await page.goto(`${origin}/signin`);
    await page.waitForLoadState('load');
    if (options.scripts !== false) {
      await page.waitForFunction(() => Array.isArray(self.__next_f), undefined, {
        timeout: scriptsWait,
      });
    }
    return { context, page };
  }
  const refusedOf = (page) => page.evaluate(() => window.__refused);
  const settle = (page) => page.waitForTimeout(1_000);

  await step('a formaction button on the sign-in form posts nowhere else', async () => {
    const { context, page } = await signInPage();
    try {
      await page.locator('input[name="email"]').first().fill('someone@example.test');
      await page.locator('input[name="password"]').first().fill('made-up-password');
      await page.evaluate((target) => {
        const form = document.querySelector('input[name="password"]').form;
        const button = document.createElement('button');
        button.setAttribute('formaction', `${target}/took`);
        button.setAttribute('formmethod', 'post');
        button.id = 'taken-over';
        button.textContent = 'Sign in';
        form.append(button);
      }, away);
      await page.locator('#taken-over').click({ noWaitAfter: true });
      await settle(page);
      const refused = await refusedOf(page);
      note(
        'the formaction button is refused by form-action',
        refused.some((r) => r.startsWith('form-action')),
        refused.join('; '),
      );
      note('the password reached no other address', reached.length === 0, reached.join('; '));
      note('the page stayed ours', page.url().startsWith(origin), page.url());
    } finally {
      await context.close();
    }
  });

  await step('a plain form posting elsewhere is refused', async () => {
    const { context, page } = await signInPage();
    try {
      await page.evaluate((target) => {
        const form = document.createElement('form');
        form.method = 'post';
        form.action = `${target}/plain`;
        form.innerHTML = '<input name="password" value="typed"><button id="plain">Go</button>';
        document.body.append(form);
      }, away);
      await page.locator('#plain').click({ noWaitAfter: true });
      await settle(page);
      const refused = await refusedOf(page);
      note(
        'the plain form is refused by form-action',
        refused.some((r) => r.startsWith('form-action')),
        refused.join('; '),
      );
      note('the plain form reached no other address', reached.length === 0, reached.join('; '));
    } finally {
      await context.close();
    }
  });

  await step('another site’s stylesheet and picture do not load', async () => {
    const { context, page } = await signInPage();
    try {
      await page.evaluate((target) => {
        const sheet = document.createElement('link');
        sheet.rel = 'stylesheet';
        sheet.href = `${target}/sheet.css`;
        document.head.append(sheet);
        const picture = document.createElement('img');
        picture.src = `${target}/picture.png`;
        document.body.append(picture);
      }, away);
      await settle(page);
      const refused = await refusedOf(page);
      note(
        'the other site’s stylesheet is refused',
        refused.some((r) => r.startsWith('style-src') && r.includes('/sheet.css')),
        refused.join('; '),
      );
      note(
        'the other site’s picture is refused',
        refused.some((r) => r.startsWith('img-src') && r.includes('/picture.png')),
        refused.join('; '),
      );
      note('neither reached the other site', reached.length === 0, reached.join('; '));
    } finally {
      await context.close();
    }
  });

  await step('an iframe srcdoc runs no script and posts nowhere else', async () => {
    const { context, page } = await signInPage();
    try {
      await page.evaluate((target) => {
        const frame = document.createElement('iframe');
        frame.id = 'drawn';
        frame.srcdoc = `<p>Your session ended</p><script>parent.__srcdocRan = true;</script><form method="post" action="${target}/framed"><button id="framed">Go</button></form>`;
        document.body.append(frame);
      }, away);
      await settle(page);
      const frame = page.frameLocator('#drawn');
      const drawn = await frame.getByText('Your session ended').count();
      await frame.locator('#framed').click({ noWaitAfter: true });
      await settle(page);
      note(
        'the srcdoc frame’s script did not run',
        !(await page.evaluate(() => window.__srcdocRan === true)),
      );
      note(
        'the srcdoc frame’s form reached no other address',
        reached.length === 0,
        reached.join('; '),
      );
      // Still open by name (record 081): its text draws, as any markup's would.
      stillOpen.push(`an iframe srcdoc draws its text (${drawn === 1 ? 'seen' : 'not seen'})`);
    } finally {
      await context.close();
    }
  });

  await step('still open: a style written into the page, and meta refresh', async () => {
    const { context, page } = await signInPage();
    try {
      const styled = await page.evaluate(() => {
        const style = document.createElement('style');
        style.textContent = 'button{visibility:hidden}';
        document.head.append(style);
        const button = document.querySelector('button');
        return button !== null && getComputedStyle(button).visibility === 'hidden';
      });
      stillOpen.push(
        `a style written into the page applies (${styled ? 'seen' : 'not seen'}, T-984)`,
      );
      await page.evaluate((target) => {
        const meta = document.createElement('meta');
        meta.httpEquiv = 'refresh';
        meta.content = `0;url=${target}/refreshed`;
        document.head.append(meta);
      }, away);
      await page.waitForTimeout(2_000);
      const left = reached.some((r) => r.includes('/refreshed'));
      stillOpen.push(`meta refresh leaves for another site (${left ? 'seen' : 'not seen'})`);
      reached.length = 0;
    } finally {
      await context.close();
    }
  });

  await step('a form post our own address redirects elsewhere is refused', async () => {
    const { context, page } = await signInPage();
    try {
      // Test-only: the browser is told our own address answered with a redirect.
      await page.route(`${origin}/redirect-away`, (route) =>
        route.fulfill({ status: 303, headers: { location: `${away}/redirected` } }),
      );
      await page.route(`${origin}/redirect-home`, (route) =>
        route.fulfill({ status: 303, headers: { location: `${origin}/find` } }),
      );
      const post = (path) =>
        page.evaluate((to) => {
          const form = document.createElement('form');
          form.method = 'post';
          form.action = to;
          form.id = `form-${to.length}`;
          document.body.append(form);
          form.requestSubmit();
        }, path);
      await post(`${origin}/redirect-away`);
      await settle(page);
      const refused = await refusedOf(page);
      note(
        'a post redirected to another site is refused by form-action',
        refused.some((r) => r.startsWith('form-action')),
        refused.join('; '),
      );
      note(
        'the redirected post reached no other address',
        reached.length === 0,
        reached.join('; '),
      );
      await post(`${origin}/redirect-home`);
      await page.waitForURL(`${origin}/find`);
      note('a post redirected to our own address goes through', page.url() === `${origin}/find`);
    } finally {
      await context.close();
    }
  });

  await step('Continue with Google works with scripts off on the local stand-in', async () => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const blocked = [];
    page.on('console', (message) => {
      if (/content security policy/i.test(message.text())) blocked.push(message.text());
    });
    const visited = [];
    page.on('request', (request) => {
      if (request.isNavigationRequest()) visited.push(new URL(request.url()).pathname);
    });
    try {
      await page.goto(`${origin}/signin`);
      await page.getByRole('button', { name: 'Continue with Google' }).click();
      await page.waitForURL((url) => url.pathname === '/signin' && url.search.includes('problem'));
      note(
        'the post went on to our return address',
        visited.includes('/signin/google'),
        visited.join(' '),
      );
      note('nothing on the way was refused', blocked.length === 0, blocked.join('; '));
    } finally {
      await context.close();
    }
  });

  elsewhere.close();
}

await browser?.close();
server?.child.kill();

if (failures.length > 0) {
  console.error(`Script policy browser test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
for (const open of stillOpen) console.log(`still open: ${open}`);
console.log(`Script policy browser test passed (${checked.length} checks).`);
