// The web app shell's check against the real built server (step 1.17), with no
// browser: npm run test:web. Builds the app (skip with --no-build), starts it on
// this computer with made-up settings on the made-up stand-in (APP_ENV=test), asks
// for addresses as different made-up people, and checks the status and the words of
// each answer, the league's own design, name and the "Powered by" mark (step 1.18): "you do not have access" for admin addresses without access (U-6),
// a draft league only for those with an admin area in it and a suspended one only
// for its owner and admins (U-9, step 2.87), forwarding (U-7), and
// the security headers on every answer.
// Then it starts the app as staging with a database address that answers nobody,
// and checks that it refuses to start (T-60). Nothing leaves this computer.
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminPlaceholder } from './admin-placeholder.mjs';
import { leagueDay, leagueDayWords, worldAtNoon } from './league-clock.mjs';
import { checkStructure, formatViolation } from './structure/index.mjs';
import { withLoopback } from './web-listen.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = path.join(root, 'apps/web');
const nextBin = createRequire(path.join(app, 'package.json')).resolve('next/dist/bin/next');

/**
 * The environment the servers start from (T-201): only what Node.js and Next.js need
 * to run on this computer, never this shell's own settings, so no real address, key
 * or secret this shell holds (DATABASE_URL, RESEND_API_KEY, STRIPE_*, SESSION_SECRET,
 * PG*, anything else) can ride along. Every setting the app reads is made up below.
 */
const runOnly = [
  'PATH',
  'PATHEXT',
  'SYSTEMROOT',
  'WINDIR',
  'COMSPEC',
  'TEMP',
  'TMP',
  'TMPDIR',
  'HOME',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMDATA',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
  'OS',
  'LANG',
];

const madeUp = {
  LOG_LEVEL: 'warn',
  EMAIL_FROM: 'hello@example.test',
};

// The made-up people's session cookies (apps/web/src/server/stand-in-ports.ts).
const tokens = {
  owner: 'local-owner-token',
  scheduler: 'local-scheduler-token',
  coach: 'local-coach-token',
  stranger: 'local-stranger-token',
  admin: 'local-admin-token',
  registrar: 'local-registrar-token',
  editor: 'local-editor-token',
  scorekeeper: 'local-scorekeeper-token',
  clubAdmin: 'local-club-admin-token',
  programScheduler: 'local-program-scheduler-token',
  otherAdmin: 'local-other-admin-token',
  // The Owls' coach, by a coach role on that one team (step 2.46).
  teamCoach: 'local-team-coach-token',
};

// The made-up leagues' ids (stand-in-ports.ts), which name the cookie of a device's "my team".
const northValley = '01900000-0000-7000-8000-000000000001';
const harborCity = '01900000-0000-7000-8000-000000000002';
const quietPines = '01900000-0000-7000-8000-000000000003';
// Two of the made-up games of the first league (stand-in-games.ts).
const liveGame = '01900000-0000-7000-8000-006a00000002';
const unassignedGame = '01900000-0000-7000-8000-006a00000003';

/** A made-up game of North Valley (apps/web/src/server/stand-in-games.ts): 1 scheduled,
 * 2 live (Hawks v Bears), 5 final (Bears v Lions), 6 in a season still being set up. */
const game = (n) => `01900000-0000-7000-8000-006a${n.toString(16).padStart(8, '0')}`;
/** The draft league's game nobody scored, two days ago, assigned to the scorekeeper. */
const draftUnscored = '01900000-0000-7000-8000-0000b20003e8';

// Which refusal the page made. Next.js 16 sends a refused page as a shell that the
// browser's script fills with the not-found or forbidden screen (record 020), so
// the refusal is read from the page's data, beside its status.
// A made-up invitation token of the right shape, which no invitation has (step 2.97).
const heldMadeUpToken = 'made-up-invitation-token-000000000000000000';
const noAccess = 'NEXT_HTTP_ERROR_FALLBACK;403';
const notFound = 'NEXT_HTTP_ERROR_FALLBACK;404';

// A link in the admin's own navigation (features/staff/staff-nav.tsx). The area's
// name alone is no proof: the site's menu has "Schedule" and "Teams" too.
const adminLink = (league, area) => `href="/${league}/admin/${area}"`;

// A page's own markup: what the browser draws before any script runs. The page's data
// (`self.__next_f.push` pieces) and every other script are left out, so words a refusal's
// copy or any other data holds cannot stand in for what is drawn.
const drawnMarkup = (html) => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');

/**
 * The page with the admin's "Your leagues" entries cut out (step 2.292): each entry's name,
 * as drawn (`data-your-league="…" dir="auto">Name`) and as the page's data carries it
 * (`\"data-your-league\":\"…\",\"dir\":\"auto\",\"children\":\"Name\"`, or a
 * list starting with the name for the league open now). A refused page is drawn by its
 * script from that data (record 020), so the data is checked too, not only the markup.
 */
const withoutYourLeagues = (html) =>
  html
    .replace(/data-your-league="[^"]*" dir="auto">[^<]*/g, 'data-your-league')
    .replace(
      /\\"data-your-league\\":\\"[^\\"]*\\",\\"dir\\":\\"auto\\",\\"children\\":\[?\\"[^\\"]*\\"/g,
      'data-your-league',
    );

/**
 * `words` nowhere in the page but in the admin's "Your leagues", which rightly names the
 * person's other leagues (step 2.292): another league's name in a refusal's heading, its
 * data or anywhere else still fails.
 */
const notOutsideYourLeagues = (words) => ({
  label: `"${words}" outside "Your leagues"`,
  problem: (html) => (withoutYourLeagues(html).includes(words) ? 'found' : undefined),
});

// The cut takes the list's entries only: a name in the list passes, the same name anywhere
// else in the markup or the data fails (proved here on every run).
{
  const entry =
    '<a href="/north-valley/admin" data-your-league="1" dir="auto">North Valley League</a>' +
    '<script>self.__next_f.push([1,"{\\"href\\":\\"/north-valley/admin\\",\\"data-your-league\\":\\"1\\",\\"dir\\":\\"auto\\",\\"children\\":\\"North Valley League\\"}"])</script>';
  const rule = notOutsideYourLeagues('North Valley');
  const leaks = [
    `${entry}<main><h1>North Valley</h1></main>`,
    `${entry}<script>self.__next_f.push([1,"[\\"$\\",\\"h1\\",null,{\\"children\\":\\"North Valley\\"}]"])</script>`,
  ];
  if (rule.problem(entry) !== undefined || leaks.some((page) => rule.problem(page) === undefined))
    throw new Error('notOutsideYourLeagues does not tell the list from a leak');
}

/**
 * The staff frame drawn in the page's markup (features/staff/staff-frame.tsx and
 * staff-nav.tsx, step 2.103): the bar on top, and the admin's own menu, both copies of it
 * (the phone's panel and the side), each marking `href` as the place the page is in, and
 * only that. The words "Admin areas" alone are no proof: they are in a refusal's copy in
 * every admin page's data.
 */
const staffFrameAt = (href) => ({
  label: `the staff frame drawn, its menu at ${href}`,
  problem(html) {
    const markup = drawnMarkup(html);
    if (!markup.includes('<header class="staff-bar">')) return 'no staff bar drawn';
    const menus = [...markup.matchAll(/<nav class="staff-nav"[^>]*>([\s\S]*?)<\/nav>/g)];
    if (menus.length !== 2) return `${menus.length} copies of the admin's menu drawn, not 2`;
    for (const [, menu] of menus) {
      const marked = [...menu.matchAll(/<a\b[^>]*\baria-current="page"[^>]*>/g)];
      // The menu carries a season chosen in the admin's picker (`?season=`, step 2.129).
      const at = marked[0]?.[0] ?? '';
      if (
        marked.length !== 1 ||
        !(at.includes(`href="${href}"`) || at.includes(`href="${href}?season=`))
      ) {
        return `the admin's menu marks ${marked.map((m) => m[0]).join(', ') || 'nothing'}`;
      }
    }
    return undefined;
  },
});

/** Exactly one main heading drawn in the page's markup. */
const oneHeading = {
  label: 'one h1',
  problem(html) {
    const count = (drawnMarkup(html).match(/<h1[\s>]/g) ?? []).length;
    return count === 1 ? undefined : `${count} h1 headings drawn, not 1`;
  },
};

/** The Lions, a team of the first league's current season (stand-in-world-seed.ts). */
const lionsTeam = '01900000-0000-7000-8000-007e00000001';

/**
 * [who, path, status, words that must be there (or a check of the drawn markup, such as
 * staffFrameAt), words that must not, forward to, extra cookies]
 *
 * Grouped by page, in the order a person meets them. A new case goes in the group of its
 * own page or area, beside the cases like it, never at the end of the list, so two steps
 * that each add one rarely touch the same lines (step 2.188, record 072).
 */
const cases = [
  // Step 2.127: the front page says what SR Leagues is and offers "Sign in" to a visitor
  // (the words it is found by changed from the placeholder's "Find your league, or start
  // one"); a signed-in person sees their leagues first, and only those they may see.
  [
    'visitor',
    '/',
    200,
    ['SR Leagues runs the websites of sports leagues', 'Sign in'],
    ['This page is not built yet.', 'Your leagues', 'Signed in as'],
  ],
  [
    'owner',
    '/',
    200,
    ['Your leagues', 'North Valley League', 'Harbor City League', 'Quiet Pines League', 'Owner'],
    ['Binned League', 'binned-league'],
  ],
  [
    'scheduler',
    '/',
    200,
    ['North Valley League', 'Scheduler', 'Quiet Pines League'],
    ['Harbor City'],
  ],
  ['coach', '/', 200, ['North Valley League', 'Coach'], ['Quiet Pines']],
  ['stranger', '/', 200, ['The leagues you belong to will be listed here'], ['North Valley']],
  [
    'owner',
    '/account',
    200,
    ['Signed in as local-owner-token@example.test', 'Your leagues', 'North Valley League'],
  ],
  // The sign-in screen names only a league this person may see (return-league.ts, U-9):
  // never a draft or a suspended league to a visitor or the coach, nor a league that does
  // not exist; a live league to anyone.
  [
    'visitor',
    '/signin?next=%2Fnorth-valley',
    200,
    ['Sign in to carry on at North Valley League.', 'Back to North Valley League'],
  ],
  // Sent to sign in from a page that refused them, "Back to" leads to the league's home,
  // never to the refusal again; signing in still goes on to the page (review of 2.157).
  [
    'visitor',
    '/signin?next=%2Fnorth-valley%2Fadmin%2Fteams',
    200,
    [
      '<a class="ui-button" data-kind="quiet" href="/north-valley">Back to North Valley League</a>',
      'name="next" value="/north-valley/admin/teams"',
    ],
  ],
  // A signed-in person refused there ("Use another account") is told who they are signed in
  // as and can sign out to use another, coming back to sign in for the same page (2.163).
  [
    'coach',
    '/signin?next=%2Fnorth-valley%2Fadmin%2Fteams',
    200,
    [
      'You are already signed in',
      'Sign out and use another account',
      'name="next" value="/signin?next=%2Fnorth-valley%2Fadmin%2Fteams"',
    ],
    ['name="password"'],
  ],
  ...['visitor', 'coach'].flatMap((who) =>
    ['%2Fquiet-pines', '%2Fquiet-pines%2Fadmin', '%2Fclosed-gate', '%2Fno-such-league'].map(
      (next) => [
        who,
        `/signin?next=${next}`,
        200,
        ['Sign in'],
        ['carry on at', 'Back to', 'Quiet Pines', 'Closed Gate'],
      ],
    ),
  ),
  // Step 2.96: the two local-only pages answer on made-up data (here APP_ENV=test) and
  // show no password; nothing is served under the kept emails' page, not its files; and
  // no page a visitor sees links to either. In staging and production they answer as an
  // unknown /signin/<name>, by the same route (apps/web/src/server/local-only.test.ts):
  // neither mode can serve a page today, as the check at the end of this file shows.
  [
    'visitor',
    '/signin/kept-emails',
    200,
    ['Emails kept on this computer', 'None of them left it'],
    ['made-up owner password'],
  ],
  [
    'visitor',
    '/signin/made-up-people',
    200,
    ['Be a made-up person', 'Olive Owner', 'owner@example.test', 'Open North Valley League as'],
    ['made-up owner password', 'made-up member password', 'local-owner-token'],
  ],
  ...['/signin/kept-emails/anything.json', '/signin/kept-emails/anything.html'].map((address) => [
    'visitor',
    address,
    404,
    [notFound],
  ]),
  ...['/', '/signin', '/signup', '/north-valley'].map((address) => [
    'visitor',
    address,
    200,
    [],
    ['/signin/kept-emails', '/signin/made-up-people'],
  ]),
  // The account button (U-8): read after the page (step 2.176), so the page holds a
  // visitor's link for everyone and nobody's address; the read says who is signed in.
  [
    'owner',
    '/north-valley',
    200,
    ['Sign in or create an account'],
    // The menu's words are the same for everyone and ride with the page; nobody's are.
    ['Signed in as', 'site-account', 'local-owner-token'],
  ],
  [
    'owner',
    `/api/v1/leagues/${northValley}/account-menu?from=%2Fnorth-valley`,
    200,
    ['"who":"Signed in as local-owner-token@example.test"', '"adminHref":"/north-valley/admin"'],
    ['"email"'],
  ],
  [
    'visitor',
    `/api/v1/leagues/${northValley}/account-menu?from=%2Fnorth-valley`,
    200,
    ['{"menu":null}'],
  ],
  [
    'visitor',
    '/north-valley',
    200,
    ['Sign in or create an account', 'href="/signin?next=%2Fnorth-valley"'],
    ['Signed in as', 'site-account', 'local-owner-token'],
  ],
  // The sign-in screens (step 1.14).
  ['visitor', '/account', 307, [], [], '/signin?next=%2Faccount'],
  [
    'owner',
    '/account',
    200,
    ['Your account', 'Your name', 'Save my name', 'Signed-in devices', 'Sign out everywhere'],
  ],
  // Google is not set up here (GOOGLE_SIGN_IN), so no screen offers it (step 2.163, M27).
  [
    'visitor',
    '/signin',
    200,
    ['Sign in', 'Forgot your password?', 'New here? Create an account'],
    ['Continue with Google'],
  ],
  // Nor does a refusal of the bot check: its words without Google (M27).
  [
    'visitor',
    '/signin?problem=botCheckFailed',
    200,
    ['We could not check that you are a person.', 'try again in a few minutes'],
    ['Continue with Google'],
  ],
  ['visitor', '/signin?problem=wrongEmailOrPassword', 200, ['Wrong email or password.']],
  ['visitor', '/signin?problem=%3Cscript%3E', 200, ['Sign in'], ['role="alert"']],
  // A lock-out is said in minutes, with the way in that does not wait (step 2.163, M28),
  // as a link, and without blaming the person (step 2.234, S-133).
  [
    'visitor',
    '/signin?problem=tooManyAttempts&wait=900',
    200,
    [
      'For safety, signing in with a password is paused for 15 minutes. To get in now, choose a new password:',
      'data-way-in="reset">Reset your password</a>',
    ],
    ['900 seconds', 'Too many tries'],
  ],
  ['visitor', '/signup', 200, ['Create your account', 'Email me a code'], ['Continue with Google']],
  // The forgotten-password route is "Choose a new password", with a way back (step 2.163).
  ['visitor', '/signin/forgot', 200, ['Choose a new password', 'Back to sign in']],
  // With no sign-up or reset under way the code screen names no address and says no code
  // was sent (step 2.163's fix round); there is no password to choose (L10): the first
  // screen again, saying why, or a signed-in person's account. The code screen's words,
  // which name the address the code went to, are checked in a browser
  // (sign-in-says-test.mjs). It draws no code box and no "Continue" that could not work:
  // "Start again" is its one filled button (step 2.102's fix round).
  [
    'visitor',
    '/signup/code',
    200,
    [
      'Enter your code',
      'Nothing is waiting for a code on this device.',
      'data-kind="main" href="/signup">Start again',
    ],
    ['we have sent', 'We sent', 'name="code"', '>Continue<'],
  ],
  ['visitor', '/signup/password', 307, [], [], '/signup?problem=proofInvalid'],
  ['visitor', '/signup?problem=proofInvalid', 200, ['That took too long. Start again.']],
  ['owner', '/signup/password', 307, [], [], '/account'],
  // The password again is for a signed-in person: anyone else signs in and comes back.
  ['visitor', '/account/confirm', 307, [], [], '/signin?next=%2Faccount%2Fconfirm'],
  ['owner', '/account/confirm', 200, ['Enter your password again'], ['Continue with Google']],
  ['visitor', '/account/inbox', 307, [], [], '/signin?next=%2Faccount%2Finbox'],
  // A signed-in person at /signin and /signup is told so (step 2.163, L10).
  [
    'owner',
    '/signin',
    200,
    ['You are already signed in', 'You are signed in as local-owner-token@example.test'],
    ['name="password"'],
  ],
  ['owner', '/signup', 200, ['You are already signed in'], ['name="email"']],
  // Signing out leaves the person on the page, told so, and only while signed out (R-30).
  ['visitor', '/?notice=signedOut', 200, ['You are signed out.']],
  ['owner', '/?notice=signedOut', 200, [], ['You are signed out.']],
  ['visitor', '/north-valley?notice=signedOut', 200, ['You are signed out.']],
  // Step 2.176 part 2: a league page is the same for everyone, so it holds the notice, hidden
  // where scripts run until the account-menu read says nobody is signed in (find-their-way).
  [
    'owner',
    '/north-valley?notice=signedOut',
    200,
    ['class="site-notice signed-out-wait"'],
    ['owner@example.test'],
  ],
  // "Sign out everywhere" asks first (step 2.163, M30).
  [
    'owner',
    '/account?ask=signOutEverywhere',
    200,
    ['Sign out every device that uses your account, this one too?', 'No, keep them signed in'],
  ],
  // The home and schedule pages (step 2.42): real content, not the placeholder; the two
  // leagues have different rounds.
  [
    'visitor',
    '/north-valley',
    200,
    // The sections' titles as step 2.147 phrased them, each under its kicker; the hero's
    // sentence and its two ways on; the call to action near the foot.
    [
      'Home',
      'Recent results',
      'The next matchups',
      'The standings',
      'On the schedule',
      'Scores, standings and the schedule for every team, all season long.',
      'See the schedule',
      'Meet the teams',
    ],
    // No fixed line under the league's name: a line of the league's own is a setting for
    // a later step, and until then none is shown.
    ['This page is not built yet.', 'Upcoming games', 'Official league site'],
  ],
  [
    'visitor',
    '/north-valley/schedule',
    200,
    ['Schedule', 'This round', 'Round 1', 'Team'],
    ['This page is not built yet.'],
  ],
  ['visitor', '/harbor-city/schedule', 200, ['Opening day', 'Other games']],
  ['visitor', '/north-valley/schedule?season=nope', 404, [notFound]],
  // The teams list and a team's page (step 2.44): record and seed, the roster by the one name
  // function, statistics as each team's setting allows; a team that is not there is not found.
  [
    'visitor',
    '/north-valley/teams',
    200,
    // The records are worked out from the season's results (step 2.152): the Owls are 2-1.
    ['Owls', 'Falcons', '2-1', 'East', 'Place', 'Record'],
    // No team of the made-up season has left the league (S-87), so none is marked.
    ['This page is not built yet.', 'data-team-left='],
  ],
  // A league's own About and Rules (step 2.285): a made-up league that wrote none has
  // neither page, and its menu offers neither.
  ['visitor', '/north-valley/about', 404, [notFound]],
  ['visitor', '/north-valley/rules', 404, [notFound]],
  // A league with no divisions says nothing about divisions on its team cards.
  ['visitor', '/harbor-city/teams', 200, ['Comets', 'Rockets', 'Meteors'], ['No division']],
  [
    'visitor',
    '/north-valley/teams/falcons',
    200,
    [
      'Falcons',
      'Roster',
      'Dana Whitfield',
      'Name not shown',
      'Left the team',
      'Schedule',
      'Results',
      'Statistics',
      'League home',
    ],
    ['This page is not built yet.', 'Fontaine', 'Make this my team'],
  ],
  [
    'visitor',
    '/north-valley/teams/owls',
    200,
    // 87: Jordan Castellanos's points this season, which a staff-only team never shows.
    ['Owls', 'Team totals', 'Roster', 'Jordan Castellanos'],
    ['Players', '>87<'],
  ],
  // Another league's team is no team of this one (the league fence, step 2.152).
  ['visitor', '/north-valley/teams/comets', 404, [notFound]],
  ['visitor', '/north-valley/teams/falcons?season=nope', 404, [notFound]],
  // Any address under a league that is no page of it is refused by the league's own gate
  // (step 2.85): "not found" for a league the visitor may see and for one they may not.
  ['visitor', '/north-valley/no-such-page/at-all', 404, [notFound]],
  [
    'visitor',
    '/quiet-pines/no-such-page/at-all',
    404,
    [notFound],
    ['This league is not published.', 'site-header'],
  ],
  ['owner', '/north-valley/admin/no-such-area/at-all', 404, [notFound]],
  // The season picker is in the header of the menu's pages, once, and carries the page's
  // other choices; a league with one season has none (step 2.85).
  [
    'visitor',
    '/north-valley/schedule?team=owls',
    200,
    ['id="site-season"', 'name="team" value="owls"', 'Spring 2026'],
  ],
  ['visitor', '/harbor-city/schedule', 200, ['Opening day'], ['id="site-season"']],
  ['owner', '/north-valley/admin/teams', 200, ['Add a team'], ['id="site-season"']],
  // The start page for members (step 2.44, U-5, R-10). North Valley keeps the league home;
  // Harbor City starts members on their team: a member with a roster place, or the team a
  // device remembers. The league home is always one tap away (start=league). Since step
  // 2.176 part 3 (T-997) the home is the same page for all and the page's my-team read
  // sends them on (coach-finds-team-test); with scripts off "My team" is in it (S-350).
  ['visitor', '/north-valley', 200, ['Recent results', 'start=league', 'href="/north-valley/my"']],
  ['coach', '/north-valley', 200, ['Recent results']],
  ['visitor', '/harbor-city', 200, ['Recent results', 'href="/harbor-city/my"']],
  ['stranger', '/harbor-city', 200, ['Recent results']],
  ['coach', '/harbor-city', 200, ['Recent results', 'href="/harbor-city/my"']],
  ['coach', '/harbor-city?start=league', 200, ['Recent results']],
  ['coach', '/harbor-city?season=winter', 200, ['Recent results']],
  [
    'visitor',
    '/harbor-city',
    200,
    ['Recent results'],
    [],
    undefined,
    `srl_my_team_${harborCity}=comets`,
  ],
  [
    'visitor',
    '/harbor-city?start=league',
    200,
    ['Recent results'],
    [],
    undefined,
    `srl_my_team_${harborCity}=comets`,
  ],
  [
    'visitor',
    '/harbor-city',
    200,
    ['Recent results'],
    [],
    undefined,
    `srl_my_team_${harborCity}=nobody`,
  ],
  [
    'visitor',
    '/harbor-city',
    200,
    ['Recent results'],
    [],
    undefined,
    `srl_my_team_${harborCity}=..%2Fx`,
  ],
  [
    'visitor',
    '/north-valley',
    200,
    ['Recent results'],
    [],
    undefined,
    `srl_my_team_${northValley}=owls`,
  ],
  // Step 2.176 part 2 (S-348): the page reads no cookie, so it holds both forms for every
  // device (with scripts on the my-team read shows the one that fits); a device that chose
  // the Rockets is served the very same page.
  [
    'visitor',
    '/harbor-city/teams/rockets',
    200,
    ['Make this my team', 'Stop using this as my team', 'League home'],
  ],
  [
    'visitor',
    '/harbor-city/teams/rockets',
    200,
    ['Make this my team', 'This is your team on this device.', 'Stop using this as my team'],
    [],
    undefined,
    `srl_my_team_${harborCity}=rockets`,
  ],
  // Step 2.168: a coach finds their team. The team page a coach is served holds no trace of
  // them (it is a visitor's); their team is read after it, privately: the coach is told of
  // the Rockets and that the league opens there, a visitor of nothing, or of the team their
  // device chose, and only a team of the league. `/my` signed out is the sign-in screen,
  // coming back; signed in, the coach's team; for someone on no team, a sentence.
  // A kept logo's address (step 2.274, T-838): a logo the league does not keep and an id of
  // the wrong shape are the one same plain "not found", never a page or another league's.
  [
    'visitor',
    '/north-valley/logos/00000000-0000-4000-8000-000000000000',
    404,
    ['Not found'],
    ['<html'],
  ],
  ['admin', '/north-valley/logos/not-a-logo', 404, ['Not found'], ['<html']],
  [
    'coach',
    '/harbor-city/teams/rockets',
    200,
    ['Make this my team', 'Rockets'],
    ['This is your team.', 'The league opens here for you.', 'data-your-team'],
  ],
  [
    'coach',
    `/api/v1/leagues/${harborCity}/my-team`,
    200,
    [
      '"teams":["rockets"]',
      '"startsOn":"rockets"',
      '"opensOn":"/harbor-city/teams/rockets"',
      '"href":"/harbor-city/teams/rockets"',
    ],
    ['herons'],
  ],
  [
    'visitor',
    `/api/v1/leagues/${harborCity}/my-team`,
    200,
    ['{"teams":[],"startsOn":null,"opensOn":null,"marked":[]}'],
    ['Your team'],
  ],
  [
    'visitor',
    `/api/v1/leagues/${harborCity}/my-team`,
    200,
    ['"marked":[{"slug":"comets"', '"mark":"Your team"'],
    ['rockets'],
    undefined,
    `srl_my_team_${harborCity}=comets`,
  ],
  [
    'visitor',
    `/api/v1/leagues/${harborCity}/my-team`,
    200,
    ['{"teams":[],"startsOn":null,"opensOn":null,"marked":[]}'],
    [],
    undefined,
    `srl_my_team_${harborCity}=herons`,
  ],
  ['visitor', '/north-valley/my', 307, [], [], '/signin?next=%2Fnorth-valley%2Fmy'],
  ['coach', '/north-valley/my', 307, [], [], '/north-valley/teams/herons'],
  [
    'stranger',
    '/north-valley/my',
    200,
    ['You are not on a team in this league this season.', 'See the teams'],
    ['This page is not built yet.'],
  ],
  // The design as variables once per page, the header and the mark (step 1.18, T-90, U-8):
  // two leagues, two looks.
  [
    'visitor',
    '/north-valley',
    200,
    ['North Valley League', 'Powered by SR Leagues', '--color-primary: #96062d', 'Schedule'],
    ['#1f5fbf'],
  ],
  [
    'visitor',
    '/harbor-city/standings',
    200,
    ['Harbor City League', 'Powered by SR Leagues', '--color-primary: #1f5fbf'],
    ['#96062d'],
  ],
  // The standings and statistics pages (step 2.43): real tables, not the placeholder; a
  // team set to staff only shows its totals and none of its players to a visitor (S-22).
  // Since step 2.195 the note on level teams is true of each team it is beside: it never
  // tells one it was "placed above".
  [
    'visitor',
    '/north-valley/standings',
    200,
    [
      'East',
      'West',
      'Owls',
      'Opening-day forfeit win over the Otters taken back: the Badgers were short of players too.',
      'The game between them puts Owls ahead.',
    ],
    ['This page is not built yet.', 'Placed above'],
  ],
  ['visitor', '/north-valley/standings?season=spring-2026', 200, ['Spring 2026', 'All teams']],
  ['visitor', '/north-valley/standings?season=nope', 404, [notFound]],
  // A season's awards (step 2.282): the made-up stand-in keeps none, so there is no page.
  ['visitor', '/north-valley/awards', 404, [notFound]],
  // A season's sponsors (step 2.283): the made-up stand-in keeps none, so there is no page.
  ['visitor', '/north-valley/sponsors', 404, [notFound]],
  [
    'visitor',
    '/north-valley/stats',
    200,
    [
      'Leaders',
      'Dana Whitfield',
      'Owls',
      // The note names the team whose totals are on the page. The Bears' players are staff
      // only too, but nothing is recorded for them, so no totals of theirs are shown and
      // the note no longer says they are (step 2.147 part 3).
      'Only team totals are shown for Owls.',
      'ui-stats',
    ],
    ['This page is not built yet.', 'shown for Bears', 'Jordan', 'Castellanos', 'Imani', 'Brooks'],
  ],
  ['coach', '/north-valley/stats', 200, ['Dana Whitfield'], ['Jordan', 'Castellanos', 'Brooks']],
  ['visitor', '/north-valley/stats?by=total', 200, ['Season totals']],
  ['visitor', '/harbor-city/stats', 200, ['Sam R.', 'Noor H.'], ['Rivera', 'Haddad']],
  // Step 2.131: player pages start on in an adult league, so its names link to them; in a
  // league with players under 18 they start off, and names link nowhere (A-15, T-757). An
  // address that seals no player is the ordinary "not found".
  // On the stand-in North Valley is the adult league and Harbor City the youth one.
  ['visitor', '/north-valley/stats', 200, ['href="/north-valley/players/', 'data-row-link']],
  ['visitor', '/north-valley/teams/herons', 200, ['href="/north-valley/players/', 'data-row-link']],
  ['visitor', '/harbor-city/stats', 200, [], ['/players/', 'data-row-link']],
  ['visitor', '/harbor-city/teams/rockets', 200, [], ['/players/', 'data-row-link']],
  ['visitor', '/north-valley/players/not-a-player', 404, [], ['This page is not built yet.']],
  ['visitor', '/north-valley/players/AAAAAAAAAAAAAAAAAAAAAA', 404, [], ['data-row-link']],
  ['visitor', '/harbor-city/standings', 200, ['Level with another team', 'TP']],
  ['scheduler', '/north-valley/admin', 200, ['Powered by SR Leagues', '--color-primary: #96062d']],
  // Someone not signed in at the admin's home (a scorekeeper's games) is sent to sign in
  // and brought back (step 2.33), and since step 2.157 at every admin area too (U-15,
  // changed November 17: this row was 403 "you do not have access" before).
  [
    'visitor',
    '/north-valley/admin',
    307,
    [],
    ['Admin areas'],
    '/signin?next=%2Fnorth-valley%2Fadmin',
  ],
  [
    'visitor',
    '/north-valley/admin/teams',
    307,
    [],
    ['Admin areas', noAccess],
    '/signin?next=%2Fnorth-valley%2Fadmin%2Fteams',
  ],
  // A scorekeeper whose phone was signed out, at their own games (finding H3 of the audit).
  [
    'visitor',
    '/north-valley/admin/games',
    307,
    [],
    ['Admin areas', noAccess],
    '/signin?next=%2Fnorth-valley%2Fadmin%2Fgames',
  ],
  // Someone the admin is not open to at all is refused on the plain screen of SR Leagues'
  // own: nothing of the admin's frame, and no way "back to the admin" (U-9).
  // The admin's home (step 2.129, part 1): "To do", each line a button to its task, today's
  // games with their scorekeeper, the season's numbers and its picker; no first-time list
  // once the season's schedule is out.
  [
    'owner',
    '/north-valley/admin',
    200,
    [
      'data-todo=""',
      'data-recent-activity=""',
      'data-todo-kind="needs-result"',
      'href="/north-valley/admin/games#needs-result"',
      'data-todo-kind="postponed"',
      'href="/north-valley/admin/games#to-reschedule"',
      'One postponed game waits for a new date',
      'data-today=""',
      'Scorekeeper: Sam Scorekeeper',
      'This season: Fall 2026',
      'Games played: ',
      'data-admin-season=""',
    ],
    ['data-first-steps=""', 'Nothing to do here yet'],
  ],
  // The season picker is the frame's, at the top of every admin screen; a chosen season
  // stays chosen in the menu's links and the picker keeps the address's other choices.
  [
    'owner',
    '/north-valley/admin/season?season=fall-2026&section=season',
    200,
    [
      'data-admin-season=""',
      'name="section" value="season"',
      'href="/north-valley/admin/games?season=fall-2026"',
    ],
  ],
  // The home's search box (step 2.129, T-869, T-870): a posted form that carries the season
  // asked; words in the address are never searched (the box posts them), so none come back.
  [
    'owner',
    '/north-valley/admin?season=fall-2026&q=hawks',
    200,
    [
      'data-admin-search=""',
      'name="q"',
      'name="league" value="north-valley"',
      'name="season" value="fall-2026"',
    ],
    ['data-found-team=', 'data-found-game=', 'data-search-none'],
  ],
  // The button lands on the Games screen's "Needs a result" list.
  ['owner', '/north-valley/admin/games', 200, ['id="needs-result"', 'Needs a result']],
  // A scheduler has Schedule and Games, so the same lines; no people lines, and none of
  // the first-time list's steps on screens that are not theirs.
  [
    'scheduler',
    '/north-valley/admin',
    200,
    ['data-todo-kind="needs-result"', 'data-todo-kind="postponed"'],
    ['href="/north-valley/admin/settings"', 'href="/north-valley/admin/people"'],
  ],
  // A registrar (People only) gets "To do" for the walk-up players (step 2.129 part 2), but
  // no games' lines, no games and no activity log; an editor, whose area is not built, gets a
  // calm panel, never an empty page (S-253).
  [
    'registrar',
    '/quiet-pines/admin',
    200,
    [adminLink('quiet-pines', 'people'), 'data-todo=""'],
    [
      'data-todo-kind="needs-result"',
      'data-today=""',
      'data-first-steps=""',
      'data-recent-activity=""',
      'Nothing to do here yet',
    ],
  ],
  // An editor (content.edit) reaches League settings for Awards and Your site (2.299, T-921).
  [
    'editor',
    '/quiet-pines/admin',
    200,
    [adminLink('quiet-pines', 'settings')],
    ['Nothing to do here yet', 'data-todo=""'],
  ],
  // A league with no published schedule: the first-time list, each line ticked when done.
  [
    'otherAdmin',
    '/still-waters/admin',
    200,
    [
      'data-first-steps=""',
      'data-step="publish-league" data-done="yes"',
      'data-step="add-teams" data-done="no"',
      'href="/still-waters/admin/teams"',
      'data-step="show-season" data-done="yes"',
      'Show the season to visitors',
      'data-step="publish-schedule" data-done="no"',
      'Nothing is waiting on you.',
    ],
  ],
  ['stranger', '/north-valley/admin', 403, [noAccess], ['Admin areas', 'Back to the admin']],
  ['coach', '/north-valley/admin/teams', 403, [noAccess], ['Admin areas', 'Back to the admin']],
  [
    'scheduler',
    '/north-valley/admin',
    200,
    [
      'Admin areas',
      adminLink('north-valley', 'schedule'),
      adminLink('north-valley', 'games'),
      staffFrameAt('/north-valley/admin'),
      oneHeading,
    ],
    [adminLink('north-valley', 'people')],
  ],
  [
    'scheduler',
    '/north-valley/admin/schedule',
    200,
    [
      adminLink('north-valley', 'schedule'),
      'Build the schedule here, round by round.',
      // The schedule generator beside the manual way (step 2.74).
      'Generate a schedule',
      'data-generate=""',
      staffFrameAt('/north-valley/admin/schedule'),
      oneHeading,
    ],
    [adminPlaceholder],
  ],
  // Each built area's page draws the staff frame, marked at its area, and one main
  // heading (step 2.103): an import under Schedule, a box score under Games.
  [
    'scheduler',
    '/north-valley/admin/schedule/import',
    200,
    ['Import games', staffFrameAt('/north-valley/admin/schedule'), oneHeading],
    [adminPlaceholder],
  ],
  // Step 2.75 fix 1: the owner's import page offers the people file, its template and the
  // upload; an import that is not there says so. Preview, apply, a refused apply and undo
  // need an upload first: people-import-test walks them with scripts on and off.
  [
    'owner',
    '/north-valley/admin/schedule/import',
    200,
    [
      'Import people and teams',
      'data-people-template=""',
      'People and teams file (CSV)',
      'Upload people and teams',
      oneHeading,
    ],
    [adminPlaceholder],
  ],
  [
    'owner',
    '/north-valley/admin/schedule/import?import=01900000-0000-7000-8000-00000000dead',
    200,
    ['That import is not there.', 'Import people and teams', oneHeading],
    [adminPlaceholder, 'data-people-import='],
  ],
  // Step 2.49: a season's divisions under Season settings (the owner's), and the league's
  // venues under Schedule (the scheduler's); a scheduler is refused the divisions.
  [
    'owner',
    '/north-valley/admin/season/divisions',
    200,
    ['Divisions', 'East', 'West', staffFrameAt('/north-valley/admin/season'), oneHeading],
    [adminPlaceholder],
  ],
  ['scheduler', '/north-valley/admin/season/divisions', 403, [noAccess]],
  [
    'scheduler',
    '/north-valley/admin/schedule/venues',
    200,
    ['Venues', 'Central Gym', 'Court 2', staffFrameAt('/north-valley/admin/schedule'), oneHeading],
    [adminPlaceholder],
  ],
  // A scorekeeper is refused both screens; someone signed out is sent to sign in and back.
  ['scorekeeper', '/north-valley/admin/season/divisions', 403, [noAccess], ['East', 'West']],
  ['scorekeeper', '/north-valley/admin/schedule/venues', 403, [noAccess], ['Central Gym']],
  [
    'visitor',
    '/north-valley/admin/season/divisions',
    307,
    [],
    ['Admin areas', noAccess],
    '/signin?next=%2Fnorth-valley%2Fadmin%2Fseason%2Fdivisions',
  ],
  [
    'visitor',
    '/north-valley/admin/schedule/venues',
    307,
    [],
    ['Admin areas', noAccess],
    '/signin?next=%2Fnorth-valley%2Fadmin%2Fschedule%2Fvenues',
  ],
  // Step 2.308: Edit site is `site.edit`'s; the stand-in keeps no site, so it says so. A
  // scorekeeper is refused it.
  [
    'owner',
    '/north-valley/admin/site',
    200,
    ['Edit site', 'no site to edit yet', staffFrameAt('/north-valley/admin/site'), oneHeading],
    [adminPlaceholder],
  ],
  ['scorekeeper', '/north-valley/admin/site', 403, [noAccess], ['no site to edit yet']],
  // Step 2.56: Standings and stats, the season's adjustments, is the owner's and the
  // admins' (standings.adjust); every other kind of person is refused it or sent to sign in.
  [
    'owner',
    '/north-valley/admin/standings',
    200,
    [
      'Standings and stats',
      'Add an adjustment',
      'See the public table',
      staffFrameAt('/north-valley/admin/standings'),
      oneHeading,
    ],
    [adminPlaceholder],
  ],
  ['scheduler', '/north-valley/admin/standings', 403, [noAccess], ['Add an adjustment']],
  ['scorekeeper', '/north-valley/admin/standings', 403, [noAccess], ['Add an adjustment']],
  ['coach', '/north-valley/admin/standings', 403, [noAccess], ['Add an adjustment']],
  ['stranger', '/north-valley/admin/standings', 403, [noAccess], ['Add an adjustment']],
  [
    'visitor',
    '/north-valley/admin/standings',
    307,
    [],
    ['Admin areas', noAccess],
    '/signin?next=%2Fnorth-valley%2Fadmin%2Fstandings',
  ],
  // Step 2.56: Games → Scorekeepers is for whoever manages games (games.manage): the owner
  // and a scheduler; a scorekeeper reaches Games but is told this page is not theirs; every
  // other kind of person is refused the area or sent to sign in.
  [
    'owner',
    '/north-valley/admin/games/scorekeepers',
    200,
    [
      'Scorekeepers',
      'Games still to be played',
      'Assign',
      staffFrameAt('/north-valley/admin/games'),
      oneHeading,
    ],
    [adminPlaceholder],
  ],
  [
    'scheduler',
    '/north-valley/admin/games/scorekeepers',
    200,
    ['Games still to be played', 'Assign', oneHeading],
    [adminPlaceholder],
  ],
  [
    'scorekeeper',
    '/north-valley/admin/games/scorekeepers',
    200,
    ['You may not change who scores these games.'],
    ['Assign'],
  ],
  ['coach', '/north-valley/admin/games/scorekeepers', 403, [noAccess], ['Assign']],
  ['stranger', '/north-valley/admin/games/scorekeepers', 403, [noAccess], ['Assign']],
  [
    'visitor',
    '/north-valley/admin/games/scorekeepers',
    307,
    [],
    ['Admin areas', noAccess],
    '/signin?next=%2Fnorth-valley%2Fadmin%2Fgames%2Fscorekeepers',
  ],
  [
    'scheduler',
    '/north-valley/admin/games',
    200,
    ['Enter the final score', staffFrameAt('/north-valley/admin/games'), oneHeading],
    [adminPlaceholder],
  ],
  [
    'scheduler',
    `/north-valley/admin/games/${game(1)}`,
    200,
    ['Box score: Tigers at Lions', staffFrameAt('/north-valley/admin/games'), oneHeading],
    [adminPlaceholder],
  ],
  // A game's own format in the games area (step 2.119): every rule of a game not under way,
  // from its season, with "Change the format"; a game under way has the button greyed (the
  // stand-in's game under way was seeded with no format fixed, so its source is not checked).
  [
    'owner',
    `/north-valley/admin/games/${game(3)}`,
    200,
    [
      'data-admin-format=',
      'data-format-source="season"',
      'data-format-facts=',
      'data-format-change=""',
      'Change the format',
    ],
    [adminPlaceholder, 'data-format-source="fixed"', 'data-format-change="" disabled'],
  ],
  [
    'owner',
    `/north-valley/admin/games/${game(2)}`,
    200,
    ['data-admin-format=', 'data-format-facts=', 'data-format-change="" disabled=""'],
    [adminPlaceholder, 'data-format-season='],
  ],
  // A scheduler at an area that is not theirs is refused inside the admin's own frame,
  // which is open to them: their own areas in its menu, and the way back to its home
  // (step 2.103). Another league's admin, which is not open to them, shows them no frame.
  // (A refusal's screen is in the page's data, so an area's address is looked for bare.)
  [
    'scheduler',
    '/north-valley/admin/teams',
    403,
    [noAccess, 'Admin areas', '/north-valley/admin/schedule', 'Back to the admin'],
    ['/north-valley/admin/people'],
  ],
  ['scheduler', '/harbor-city/admin/teams', 403, [noAccess], ['Admin areas', 'Back to the admin']],
  // An area with no screen yet is the placeholder, in the words the checks around this
  // one look for to prove a real screen has replaced it (scripts/admin-placeholder.mjs).
  ['owner', '/north-valley/admin/registration', 200, [adminPlaceholder, 'Back to the admin']],
  // Admin → People (step 2.50): everyone in the league, searched by name, with the form to
  // add someone; each name leads to their record. A scorekeeper is refused it.
  [
    'owner',
    '/north-valley/admin/people',
    200,
    [
      'Everyone in the league, on a team or not.',
      'Search by name',
      'Add a person',
      'Dana Whitfield',
      'Leo Fischer',
      staffFrameAt('/north-valley/admin/people'),
      oneHeading,
    ],
    [adminPlaceholder],
  ],
  ['owner', '/north-valley/admin/people?q=fisch', 200, ['Leo Fischer'], ['Dana Whitfield']],
  ['scorekeeper', '/north-valley/admin/people', 403, [noAccess], ['Dana Whitfield']],
  ['owner', '/north-valley/admin/people/not-a-person', 404, [notFound]],
  // Admin → Teams (step 2.51): the season's teams and the form to add one.
  [
    'owner',
    '/north-valley/admin/teams',
    200,
    [
      'Teams of Fall 2026',
      'Lions',
      'Owls',
      'Add a team',
      'Web address name',
      staffFrameAt('/north-valley/admin/teams'),
      oneHeading,
    ],
    [adminPlaceholder],
  ],
  // Each league's own teams: the youth league's, none of the first league's.
  ['owner', '/harbor-city/admin/teams', 200, ['Comets', 'Add a team'], ['Lions']],
  // A team's page is under Teams.
  [
    'owner',
    `/north-valley/admin/teams/${lionsTeam}`,
    200,
    [
      'Lions',
      staffFrameAt('/north-valley/admin/teams'),
      oneHeading,
      'data-team-part="roster"',
      'data-team-part="details"',
    ],
    [adminPlaceholder, 'If this team leaves the league', 'Remove from the league list'],
  ],
  // Step 2.184: a team's page opens on its roster; the leaving panel is in its details.
  [
    'owner',
    `/north-valley/admin/teams/${lionsTeam}?part=details`,
    200,
    [
      'Lions',
      // S-87: what marking a team as having left does, its button, and its later games.
      'If this team leaves the league',
      'data-team-left-panel="playing"',
      'data-team-left-button="mark"',
      `href="/north-valley/admin/games?later=${lionsTeam}#later"`,
    ],
    [adminPlaceholder, 'data-team-left-button="undo"'],
  ],
  ['owner', '/north-valley/admin/teams/not-a-team', 404, [notFound]],
  // Step 2.354 (S-416): Where schools are, the front door to divisions by place. The stand-in
  // keeps no place, so every team is in no school and has none; staff only (S-405). Its
  // words are the league's word for a team (S-444): "team" by default.
  [
    'owner',
    '/north-valley/admin/teams/places',
    200,
    ['Where teams are', 'teams have a place', 'Teams on their own', 'Paste a list', 'No place yet'],
    [adminPlaceholder],
  ],
  ['coach', '/north-valley/admin/teams/places', 403, [noAccess], ['Paste a list']],
  ['scorekeeper', '/north-valley/admin/teams/places', 403, [noAccess], ['Paste a list']],
  ['owner', '/north-valley/admin/teams', 200, ['href="/north-valley/admin/teams/places?season=']],
  ['scheduler', '/harbor-city/admin', 403, [noAccess]],
  // Since step 2.267 each section is its own page (`?section=`) and each setting's form its
  // own page in it (`&setting=`, T-822): the rows below read each where it now is.
  [
    'owner',
    '/north-valley/admin/settings?section=league',
    200,
    [
      'League settings',
      adminLink('north-valley', 'people'),
      adminLink('north-valley', 'teams'),
      staffFrameAt('/north-valley/admin/settings'),
      // The Export row (step 2.132), drawn for the league's owner and admins.
      'href="/north-valley/admin/settings/export"',
      // The Delete row (step 2.133), drawn for the owner only.
      'href="/north-valley/admin/settings/delete"',
      oneHeading,
    ],
  ],
  // Profile (step 2.125), with the short name's forwarding sentence.
  [
    'owner',
    '/north-valley/admin/settings?section=league&setting=short-name',
    200,
    [
      'Profile',
      'the old address keeps forwarding to the new one for 12 months',
      staffFrameAt('/north-valley/admin/settings'),
      oneHeading,
    ],
  ],
  // Words (step 2.139): the league's own words, one box for one and one for many.
  [
    'owner',
    '/north-valley/admin/settings?section=league&setting=words',
    200,
    [
      'id="settings-words"',
      'name="words.division.one"',
      'name="words.round.many"',
      'In place of &quot;captain&quot;',
      'Save the words',
      oneHeading,
    ],
  ],
  // The league logo's own page (step 2.274): the stand-in keeps no logos, so no form there.
  [
    'owner',
    '/north-valley/admin/settings?section=league&setting=logo',
    200,
    [staffFrameAt('/north-valley/admin/settings'), oneHeading],
    ['data-form="league-crest"'],
  ],
  // Drawn from the declarations (step 2.48): label, default and what it accepts.
  [
    'owner',
    '/north-valley/admin/settings?section=privacy&setting=start-page',
    200,
    ['Where members land first', 'The league home', 'Now: The league home', oneHeading],
  ],
  [
    'owner',
    '/north-valley/admin/settings?section=scoring&setting=who-may-score',
    200,
    ['We start every league on: Any game.', 'Now: Any game', oneHeading],
  ],
  [
    'owner',
    '/north-valley/admin/settings?section=scoring&setting=change-format',
    200,
    ['We start every league on: Yes.', 'Now: Yes', oneHeading],
  ],
  // An editor (content.edit, no league.settings; 2.299, T-921, T-935) opens League settings
  // and is drawn none of the league's own settings. The stand-in keeps no awards or
  // sponsors, so its Awards and Your site rows are not drawn here (a browser test on the
  // made-up database must show them).
  [
    'editor',
    '/quiet-pines/admin/settings',
    200,
    ['<h1 dir="auto">League settings</h1>'],
    ['setting=who-plays', 'section=scoring', 'section=league&amp;setting=profile'],
  ],
  ['scheduler', '/north-valley/admin/settings', 403, [noAccess]],
  ['coach', '/north-valley/admin/settings', 403, [noAccess]],
  // League settings → Admins → Activity log (step 2.77, A-6): only the owner and the
  // league's admins open it; everyone else is refused and sees none of its entries.
  [
    'owner',
    '/north-valley/admin/settings/activity',
    200,
    ['Activity log', 'What was changed', 'Who', 'Show', oneHeading],
  ],
  ['admin', '/quiet-pines/admin/settings/activity', 200, ['Activity log', 'What was changed']],
  ['scheduler', '/north-valley/admin/settings/activity', 403, [noAccess], ['What was changed']],
  ['coach', '/north-valley/admin/settings/activity', 403, [noAccess], ['What was changed']],
  ['stranger', '/north-valley/admin/settings/activity', 403, [noAccess], ['What was changed']],
  ['scorekeeper', '/north-valley/admin/settings/activity', 403, [noAccess], ['What was changed']],
  ['registrar', '/quiet-pines/admin/settings/activity', 403, [noAccess], ['What was changed']],
  // League settings → Export (step 2.132, O-9): the owner and the league's admins open it.
  // The stand-in holds no exports (they are made on the database): an empty list,
  // "Prepare export" and the plain sentence why it cannot prepare one, never the error
  // page. Everyone else is refused and is offered nothing to prepare.
  [
    'owner',
    '/north-valley/admin/settings/export',
    200,
    [
      'Export',
      'Prepare export',
      'Your exports',
      'You have not prepared an export yet.',
      'This copy of the app runs without a database, so it cannot prepare an export.',
      'data-form="prepare-export"',
      staffFrameAt('/north-valley/admin/settings'),
      oneHeading,
    ],
  ],
  ['admin', '/quiet-pines/admin/settings/export', 200, ['Export', 'Prepare export']],
  ['scheduler', '/north-valley/admin/settings/export', 403, [noAccess], ['Prepare export']],
  ['coach', '/north-valley/admin/settings/export', 403, [noAccess], ['Prepare export']],
  ['stranger', '/north-valley/admin/settings/export', 403, [noAccess], ['Prepare export']],
  ['scorekeeper', '/north-valley/admin/settings/export', 403, [noAccess], ['Prepare export']],
  ['registrar', '/quiet-pines/admin/settings/export', 403, [noAccess], ['Prepare export']],
  // League settings → Delete this league (step 2.133, O-10, T-625): the owner's only. It
  // says what deleting does and asks for the name and the password on one form; an admin
  // who is not the owner is refused it and is shown no Delete row; everyone else refused.
  [
    'owner',
    '/north-valley/admin/settings/delete',
    200,
    [
      'Delete this league',
      'Deleting hides the league from everyone at once',
      'our staff can bring the league back exactly as it was',
      'After 30 days the league is erased for good',
      'Your password',
      'data-form="delete-league"',
      staffFrameAt('/north-valley/admin/settings'),
      oneHeading,
    ],
  ],
  ['admin', '/quiet-pines/admin/settings/delete', 403, [noAccess], ['data-form="delete-league"']],
  [
    'admin',
    '/quiet-pines/admin/settings?section=league',
    200,
    ['Export'],
    ['/quiet-pines/admin/settings/delete'],
  ],
  ['scheduler', '/north-valley/admin/settings/delete', 403, [noAccess], ['Your password']],
  ['coach', '/north-valley/admin/settings/delete', 403, [noAccess], ['Your password']],
  ['stranger', '/north-valley/admin/settings/delete', 403, [noAccess], ['Your password']],
  ['scorekeeper', '/north-valley/admin/settings/delete', 403, [noAccess], ['Your password']],
  ['registrar', '/quiet-pines/admin/settings/delete', 403, [noAccess], ['Your password']],
  // League settings → Hand over this league (step 2.133 part 3, O-7, S-185): the owner's
  // page (the stand-in reads only, so its owner has no open offer); an admin it does not
  // name and everyone else are refused it. Settings shows the owner the way there.
  [
    'owner',
    '/north-valley/admin/settings/hand-over',
    200,
    [
      'Hand over this league',
      'A league always has one owner',
      staffFrameAt('/north-valley/admin/settings'),
      oneHeading,
    ],
    ['data-form="accept-ownership"', 'data-form="withdraw-ownership-offer"'],
  ],
  [
    'owner',
    '/north-valley/admin/settings?section=league',
    200,
    ['/north-valley/admin/settings/hand-over'],
  ],
  // Review of step 2.176 part 2: a page's own refusal (the proxy let an admin through; only
  // the owner may hand over) still names the person and their roles: an admin address is
  // never kept, so its refusal is drawn for whoever asked, not a visitor's "Sign in".
  [
    'admin',
    '/quiet-pines/admin/settings/hand-over',
    403,
    [noAccess, 'You are signed in as local-admin-token@example.test.'],
    ['Offer the league'],
  ],
  // League settings → Set-up (step 2.269, S-227): the stand-in's leagues are set up, so the
  // owner is told so and offered nothing, on the page and on the admin home; whoever may not
  // change the league's settings is refused it.
  [
    'owner',
    '/north-valley/admin/settings/setup',
    200,
    // Set up already (step 2.269 part 3): only the kind of league, asked again; nothing
    // changes until the owner says yes on the next screen.
    [
      'This league is set up',
      'data-setup="later"',
      'See what changes',
      staffFrameAt('/north-valley/admin/settings'),
      oneHeading,
    ],
    ['data-setup-step="place"', 'data-setup-step="who"', 'Skip the set-up', 'value="skip"'],
  ],
  ['owner', '/north-valley/admin', 200, ['/north-valley/admin/settings'], ['Set up your league']],
  ['coach', '/north-valley/admin/settings/setup', 403, [noAccess], ['This league is set up']],
  ['stranger', '/north-valley/admin/settings/setup', 403, [noAccess], ['This league is set up']],
  ['scheduler', '/north-valley/admin/settings/hand-over', 403, [noAccess], ['Offer the league']],
  ['coach', '/north-valley/admin/settings/hand-over', 403, [noAccess], ['Offer the league']],
  ['stranger', '/north-valley/admin/settings/hand-over', 403, [noAccess], ['Offer the league']],
  ['scorekeeper', '/north-valley/admin/settings/hand-over', 403, [noAccess], ['Offer the league']],
  ['registrar', '/quiet-pines/admin/settings/hand-over', 403, [noAccess], ['Offer the league']],
  // Leave this league (step 2.133 part 3, O-7): anyone signed in but the owner, with the
  // password again; the owner is told to hand it over or delete it first; a visitor signs in.
  [
    'owner',
    '/north-valley/my/leave',
    200,
    [
      'You own this league, so you cannot leave it',
      'href="/north-valley/admin/settings/hand-over"',
      'href="/north-valley/admin/settings/delete"',
      oneHeading,
    ],
    ['data-form="leave-league"'],
  ],
  [
    'coach',
    '/north-valley/my/leave',
    200,
    ['Leave this league', 'Leaving ends your access', 'data-form="leave-league"', oneHeading],
    ['You own this league'],
  ],
  ['visitor', '/north-valley/my/leave', 307, [], [], '/signin?next=%2Fnorth-valley%2Fmy%2Fleave'],
  // League settings → Admins (step 2.97, P4 §4): only someone who may manage access for the
  // whole league (the owner, an admin) opens it; everyone else is refused, and a refused
  // person never sees who has access.
  [
    'owner',
    '/north-valley/admin/settings/admins',
    200,
    ['Admins', 'Invite someone', 'People with access', 'Send the invitation', oneHeading],
  ],
  [
    'admin',
    '/quiet-pines/admin/settings/admins',
    200,
    ['Admins', 'Invite someone', 'People with access'],
  ],
  ['scheduler', '/north-valley/admin/settings/admins', 403, [noAccess], ['People with access']],
  ['coach', '/north-valley/admin/settings/admins', 403, [noAccess], ['People with access']],
  ['stranger', '/north-valley/admin/settings/admins', 403, [noAccess], ['People with access']],
  ['scorekeeper', '/north-valley/admin/settings/admins', 403, [noAccess], ['People with access']],
  ['registrar', '/quiet-pines/admin/settings/admins', 403, [noAccess], ['People with access']],
  // League settings → Bin (step 2.77, A-5, T-308): the owner and admins see it whole; a
  // scheduler sees the games (and venues), a registrar the people, each only their part;
  // whoever may bring back nothing is refused and sees nothing of what is in it.
  [
    'owner',
    '/north-valley/admin/settings/bin',
    200,
    ['Bin', 'Removed teams', 'Removed people', 'Removed games', oneHeading],
  ],
  ['admin', '/quiet-pines/admin/settings/bin', 200, ['Bin', 'Removed teams']],
  [
    'scheduler',
    '/north-valley/admin/settings/bin',
    200,
    ['Bin', 'Removed games'],
    ['Removed teams', 'Removed people'],
  ],
  ['coach', '/north-valley/admin/settings/bin', 403, [noAccess], ['Removed teams']],
  ['stranger', '/north-valley/admin/settings/bin', 403, [noAccess], ['Removed teams']],
  ['scorekeeper', '/north-valley/admin/settings/bin', 403, [noAccess], ['Removed teams']],
  [
    'registrar',
    '/quiet-pines/admin/settings/bin',
    200,
    ['Bin', 'Removed people'],
    ['Removed teams', 'Removed games'],
  ],
  // The invitation's accept page (step 2.97, record 086): with no link held, everyone gets
  // the one answer for a link that does not work; a visitor holding a link is offered
  // signing in or up and nothing about the league; a signed-in person holding a link that
  // is no invitation is told it does not work, as for every link that does not.
  [
    'visitor',
    '/north-valley/invitation',
    200,
    ['This link does not work'],
    ['Accept the invitation'],
  ],
  [
    'visitor',
    '/north-valley/invitation',
    200,
    ['Your invitation', 'Sign in', 'Create an account'],
    ['invites you to help run it', 'This link does not work'],
    undefined,
    `srl_invitation=${heldMadeUpToken}`,
  ],
  [
    'owner',
    '/north-valley/invitation',
    200,
    ['This link does not work'],
    ['Accept the invitation'],
    undefined,
    `srl_invitation=${heldMadeUpToken}`,
  ],
  [
    'stranger',
    '/north-valley/invitation',
    200,
    ['This link does not work'],
    ['Accept the invitation'],
  ],
  // Season settings' first panel (step 2.182, A-18): who can see a season, shown or
  // hidden by the owner or an admin after one question; never a scheduler's.
  [
    'owner',
    '/north-valley/admin/season?section=season',
    200,
    [
      'Who can see this season',
      'Everyone can see Fall 2026.',
      'Hide it again',
      // Drawn inside the staff frame, its menu at Season settings (step 2.103).
      staffFrameAt('/north-valley/admin/season'),
      oneHeading,
    ],
    [adminPlaceholder, 'Show this season to visitors', 'data-start-season-form'],
  ],
  // "Start a new season" is a row of Season with its own page (step 2.267, T-822).
  [
    'owner',
    '/north-valley/admin/season?section=season&setting=start',
    200,
    [
      // Step 2.245: the start form asks the clock and the mercy rule, a form with its own
      // state (a refusal keeps what was typed), filled with Fall 2026's: a running clock.
      'data-form="start-season"',
      'When a foul is called, does the game clock stop?',
      'name="clockMode" value="stop"',
      'name="clockMode" checked="" value="running"',
      'name="mercyLead"',
      // After step 2.123: when team fouls start again, the settings' three choices, Fall
      // 2026's (no choice saved: each period) chosen, and what it counts said under them.
      'name="teamFoulsReset" checked="" value="period"',
      'name="teamFoulsReset" value="half"',
      'name="teamFoulsReset" value="game"',
      'data-team-fouls-said',
      '$ACTION_KEY',
      // Drawn inside the staff frame, its menu at Season settings (step 2.103).
      staffFrameAt('/north-valley/admin/season'),
      oneHeading,
    ],
    [adminPlaceholder, 'Show this season to visitors', 'data-start-season-form'],
  ],
  [
    'owner',
    '/north-valley/admin/season?season=winter-2027&section=season',
    200,
    ['Only the people who run the league can see Winter 2027.', 'Show this season to visitors'],
    ['Everyone can see', 'Yes, show it'],
  ],
  // A season the league does not list: the current one, said plainly, never "no season".
  [
    'owner',
    '/north-valley/admin/season?season=no-such-season&section=season',
    200,
    ['That season was not found, so this page shows Fall 2026.', 'Everyone can see Fall 2026.'],
    ['This league has no season yet.'],
  ],
  // An address alone never makes the panel say something happened that did not.
  [
    'owner',
    '/north-valley/admin/season?season=winter-2027&done=shown&section=season',
    200,
    ['Only the people who run the league can see Winter 2027.'],
    ['Visitors can see Winter 2027 now.'],
  ],
  [
    'owner',
    '/north-valley/admin/season?season=winter-2027&ask=show&section=season',
    200,
    [
      'Visitors will see its teams, schedule and results.',
      'Yes, show it',
      'No, keep it hidden',
      staffFrameAt('/north-valley/admin/season'),
      oneHeading,
    ],
  ],
  // Hiding the current season, with a game being scored (Hawks v Bears), says both.
  [
    'owner',
    '/north-valley/admin/season?ask=hide&section=season',
    200,
    [
      'Hide Fall 2026 from visitors?',
      'will show another season visitors can see instead',
      'A game of Fall 2026 is being scored right now',
      'Yes, hide it',
      staffFrameAt('/north-valley/admin/season'),
      oneHeading,
    ],
  ],
  // In a league not published, a shown season is never said to be seen by visitors; and
  // since step 2.155 part 6 a typed `done=shown` says nothing (the answer is a one-time notice).
  [
    'owner',
    '/quiet-pines/admin/season?done=shown&section=season',
    200,
    ['is shown, but visitors cannot see this league until it is published.'],
    [
      'Everyone can see',
      'Visitors can see',
      'Visitors will see its',
      'is shown. Visitors will see it once the league is published.',
    ],
  ],
  [
    'owner',
    '/quiet-pines/admin/season?ask=hide&section=season',
    200,
    ['Yes, hide it'],
    ['Everyone can see', 'Visitors can see', 'Visitors will see its'],
  ],
  [
    'owner',
    '/old-meadow/admin/season?section=season',
    200,
    ['A season that is over stays shown'],
    ['Hide it again', 'Show this season to visitors'],
  ],
  ['scheduler', '/north-valley/admin/season', 403, [noAccess], ['Who can see this season']],
  ['scorekeeper', '/north-valley/admin/season', 403, [noAccess], ['Who can see this season']],
  // The tracker (step 2.33): a signed-in account allowed to score that game, and nobody
  // else, another league's admin included (U-6). Hawks v Bears is live; Lions v Tigers is
  // the scorekeeper's; game 3 is assigned to nobody (any scorekeeper may score it).
  ['scheduler', `/north-valley/score/${liveGame}`, 200, ['Score a game', 'Bears at Hawks']],
  [
    'scorekeeper',
    `/north-valley/score/${liveGame}`,
    200,
    ['Bears at Hawks', 'Opening the game', 'rel="manifest"', 'name="theme-color"'],
  ],
  // The tracker on the home screen and with no signal (step 2.38): its manifest and its
  // worker are the same for everyone and every league, and read nothing of the league.
  ...['visitor', 'scorekeeper', 'coach'].flatMap((who) => [
    [
      who,
      `/north-valley/score/manifest.webmanifest?game=${liveGame}`,
      200,
      [
        '"display":"standalone"',
        '"scope":"/north-valley/score/"',
        `"start_url":"/north-valley/score/${liveGame}"`,
      ],
      ['North Valley'],
    ],
    [who, '/north-valley/score/tracker-worker.js', 200, ['keptAddressOf', 'mayReplaceStored']],
  ]),
  [
    'visitor',
    '/north-valley/score/manifest.webmanifest?game=nope',
    200,
    ['"scope":"/north-valley/score/"'],
    ['start_url'],
  ],
  ['scorekeeper', `/north-valley/score/${unassignedGame}`, 200, ['Lions at Hawks']],
  ['owner', `/north-valley/score/${liveGame}`, 200, ['Bears at Hawks']],
  ['coach', `/north-valley/score/${liveGame}`, 403, [noAccess], ['Bears at Hawks']],
  // Someone not signed in is sent to sign in, told why, and brought back to the game.
  [
    'visitor',
    `/north-valley/score/${liveGame}`,
    307,
    [],
    ['Bears at Hawks'],
    `/signin?problem=signInToScore&next=%2Fnorth-valley%2Fscore%2F${liveGame}`,
  ],
  ['visitor', '/signin?problem=signInToScore', 200, ['Sign in to score this game.']],
  ['otherAdmin', `/north-valley/score/${liveGame}`, 403, [noAccess], ['Bears at Hawks']],
  // The upload of a copy of a game (step 2.70): whoever may score the game, and nobody else,
  // in the league's frame; the form is drawn by the page's script. "Your games" links to it.
  ...['owner', 'scheduler', 'scorekeeper'].map((who) => [
    who,
    `/north-valley/score/${liveGame}/upload`,
    200,
    ['Upload a copy of the game', 'Bears at Hawks', 'data-copy-file', 'Upload the copy'],
    [noAccess],
  ]),
  // The staff of the draft league only (admin, registrar, editor, club admin, program
  // scheduler) score nothing in this league, as a coach or another league's admin.
  ...[
    'coach',
    'teamCoach',
    'stranger',
    'admin',
    'registrar',
    'editor',
    'clubAdmin',
    'programScheduler',
    'otherAdmin',
  ].map((who) => [
    who,
    `/north-valley/score/${liveGame}/upload`,
    403,
    [noAccess],
    ['Bears at Hawks'],
  ]),
  [
    'visitor',
    `/north-valley/score/${liveGame}/upload`,
    307,
    [],
    ['Bears at Hawks'],
    `/signin?problem=signInToScore&next=%2Fnorth-valley%2Fscore%2F${liveGame}%2Fupload`,
  ],
  ['owner', '/north-valley/score/game-1/upload', 404, [notFound], ['Upload the copy']],
  [
    'owner',
    `/harbor-city/score/${liveGame}/upload`,
    404,
    [notFound],
    ['Bears at Hawks', 'North Valley'],
  ],
  [
    'scorekeeper',
    '/north-valley/admin',
    200,
    [`href="/north-valley/score/${liveGame}/upload"`, 'Upload a copy of this game'],
  ],
  // No such game: "Page not found" with status 404, in the tracker's own look, with the way
  // back (step 2.33; status 404 since step 2.157).
  [
    'owner',
    '/north-valley/score/game-1',
    404,
    [notFound, 'We could not find that game.', 'Back to your games'],
    [noAccess],
  ],
  // Another league's game asked for through this league's address is not there: status 404
  // and nothing of the other league (step 2.157).
  [
    'owner',
    `/harbor-city/score/${liveGame}`,
    404,
    [notFound, 'We could not find that game.'],
    ['Bears at Hawks', 'North Valley'],
  ],
  // The same in the admin's games: the box score of another league's game, "Page not
  // found" in the box score's own words (step 2.157).
  [
    'owner',
    `/harbor-city/admin/games/${liveGame}`,
    404,
    [notFound, 'That game is not there, or you may not score it.', 'Back to the games'],
    // The owner owns North Valley too, so its name is in the admin's "Your leagues" (step
    // 2.292): nowhere else, nor the game, by its names and its own addresses.
    [
      'Bears at Hawks',
      notOutsideYourLeagues('North Valley'),
      `/north-valley/admin/games/${liveGame}`,
      `/north-valley/score/${liveGame}`,
      noAccess,
    ],
  ],
  // Every box score a person cannot open is the same 404, never a page answered 200 (step
  // 2.157): a game not assigned to a scorekeeper in the draft league, which scores assigned
  // games only (the same game the tracker refuses them above), a game of
  // an archived league (nobody scores there), and an address that is no game.
  [
    'scorekeeper',
    `/quiet-pines/admin/games/${liveGame}`,
    404,
    [notFound, 'That game is not there, or you may not score it.'],
    [noAccess],
  ],
  [
    'owner',
    `/old-meadow/admin/games/${liveGame}`,
    404,
    [notFound, 'That game is not there, or you may not score it.'],
    [noAccess],
  ],
  // A tracked game's "Edit the box score" grid (step 2.65): another league's game is the
  // same 404, nothing of it said; a game with no plays saved by the tracker has no such grid.
  [
    'owner',
    `/harbor-city/admin/games/${liveGame}/edit`,
    404,
    [notFound, 'That game is not there, or you may not score it.'],
    // North Valley's name is in "Your leagues" (step 2.292), nowhere else; the game's
    // addresses are not.
    [
      'Bears at Hawks',
      notOutsideYourLeagues('North Valley'),
      `/north-valley/admin/games/${liveGame}`,
      `/north-valley/score/${liveGame}`,
      'Edit box score',
    ],
  ],
  [
    'owner',
    `/north-valley/admin/games/${game(1)}/edit`,
    404,
    [notFound, 'That game is not there, or you may not score it.'],
    ['Edit box score', 'data-tracked-grid'],
  ],
  [
    'owner',
    `/north-valley/admin/games/${game(99)}`,
    404,
    [notFound, 'That game is not there, or you may not score it.'],
    [noAccess],
  ],
  // A scorekeeper's admin: their games, each with a button to the tracker (P4 §4).
  [
    'scorekeeper',
    '/north-valley/admin',
    200,
    [
      'Your games',
      // Its two ways (S-222, step 2.265): the game under way offers "Live" to the tracker.
      'data-way="live"',
      '>Live</a>',
      `href="/north-valley/score/${liveGame}"`,
      staffFrameAt('/north-valley/admin'),
      oneHeading,
    ],
    [adminPlaceholder],
  ],
  // A game's page (step 2.45): drawn with how the game stands, its live part ready to
  // follow it; a finished game's result; a game not started; a game that is not this
  // league's, not public yet, or not an id is not found. The Bears show their players'
  // numbers to their staff only, so none of their names is on the page (S-22).
  [
    'visitor',
    `/north-valley/games/${game(2)}`,
    200,
    ['Bears at Hawks', 'The game, live', 'data-live-status="live"', 'Live', 'Play by play'],
    ['This page is not built yet.', 'Bearsley'],
  ],
  [
    'visitor',
    `/north-valley/games/${game(5)}`,
    200,
    ['Lions at Bears', 'Final', 'Box scores', 'Only the final score was recorded for this game.'],
    ['Corrected on'],
  ],
  ['visitor', `/north-valley/games/${game(1)}`, 200, ['This game has not started yet.']],
  ['visitor', `/north-valley/games/${game(6)}`, 404, [notFound]],
  ['visitor', `/north-valley/games/${game(99)}`, 404, [notFound]],
  ['visitor', '/north-valley/games/not-a-game', 404, [notFound]],
  ['visitor', `/harbor-city/games/${game(2)}`, 404, [notFound]],
  ['visitor', `/quiet-pines/games/${game(2)}`, 404, [notFound]],
  // An address that is no game: "Page not found", status 404 (step 2.157).
  ['scheduler', '/north-valley/score/game-1', 404, [notFound, 'We could not find that game.']],
  ['coach', '/north-valley/score/game-1', 403, [noAccess]],
  ['visitor', '/quiet-pines', 404, [notFound]],
  ['coach', '/quiet-pines', 404, [notFound]],
  ['stranger', '/quiet-pines/admin', 404, [notFound], [noAccess]],
  ['otherAdmin', '/quiet-pines', 404, [notFound], ['This league is not published.']],
  ['otherAdmin', '/quiet-pines/admin', 404, [notFound], [noAccess, 'Admin areas']],
  ['owner', '/quiet-pines', 200, ['This league is not published.']],
  [
    'owner',
    '/quiet-pines/admin',
    200,
    ['Admin areas', staffFrameAt('/quiet-pines/admin'), oneHeading],
  ],
  // Everyone with an admin area in a draft league may open it (step 2.87).
  ['admin', '/quiet-pines/admin', 200, [adminLink('quiet-pines', 'settings')]],
  ['scheduler', '/quiet-pines', 200, ['This league is not published.']],
  [
    'scheduler',
    '/quiet-pines/admin',
    200,
    [adminLink('quiet-pines', 'schedule'), adminLink('quiet-pines', 'games')],
    [adminLink('quiet-pines', 'people')],
  ],
  [
    'programScheduler',
    '/quiet-pines/admin/schedule',
    200,
    // The draft league's season is of the program this scheduler holds (step 2.152).
    [adminLink('quiet-pines', 'schedule'), 'Build the schedule here, round by round.'],
    [adminPlaceholder],
  ],
  [
    'registrar',
    '/quiet-pines/admin',
    200,
    [adminLink('quiet-pines', 'registration'), adminLink('quiet-pines', 'people')],
    [adminLink('quiet-pines', 'games'), adminLink('quiet-pines', 'settings')],
  ],
  ['registrar', '/quiet-pines/admin/schedule', 403, [noAccess]],
  // A registrar runs People (P4 §4) and may enter a person's private details (R-16).
  [
    'registrar',
    '/quiet-pines/admin/people',
    200,
    ['Add a person', 'Private details', 'Date of birth (optional)'],
    [adminPlaceholder],
  ],
  ['editor', '/quiet-pines', 200, ['This league is not published.']],
  [
    'editor',
    '/quiet-pines/admin',
    200,
    [adminLink('quiet-pines', 'site')],
    [adminLink('quiet-pines', 'schedule')],
  ],
  // The draft league has the same games, scores assigned games only and gives the live
  // one to its admin (stand-in-ports.ts): its scorekeeper is refused it (P7 §5.1), with the
  // tracker's own words and the way back, not the league's "no access" (step 2.33).
  [
    'scorekeeper',
    `/quiet-pines/score/${liveGame}`,
    200,
    ['You are not assigned to score this game.', 'href="/quiet-pines/admin"'],
    ['Bears at Hawks', noAccess],
  ],
  [
    'scorekeeper',
    `/quiet-pines/score/${unassignedGame}`,
    200,
    ['You are not assigned to score this game.'],
    ['Lions at Hawks', noAccess],
  ],
  // Step 2.153: "Score this game" on the public pages is read after the page, for the person
  // signed in only. The page a scorekeeper is served holds no trace of it, as a visitor's;
  // the read gives a scorekeeper the games they may score (in the draft league, which scores
  // assigned games only, only theirs) and gives a visitor, a coach and another league's
  // admin nothing, privately.
  [
    'scorekeeper',
    '/north-valley/schedule',
    200,
    ['Hawks'],
    ['Score this game', 'Enter the score', '/north-valley/score/'],
  ],
  [
    'scorekeeper',
    `/api/v1/leagues/${northValley}/scoring?games=${liveGame},${game(5)}`,
    200,
    [`"href":"/north-valley/score/${liveGame}"`, '"kind":"score"', '"score":"Live"'],
    [game(5)],
  ],
  ...['visitor', 'coach', 'otherAdmin'].map((who) => [
    who,
    `/api/v1/leagues/${northValley}/scoring?games=${liveGame},${unassignedGame}`,
    200,
    ['{"games":[]}'],
    [liveGame, unassignedGame, 'Score this game'],
  ]),
  [
    'scorekeeper',
    `/api/v1/leagues/${quietPines}/scoring?games=${liveGame},${unassignedGame},${game(4)},${draftUnscored}`,
    200,
    [`"gameId":"${draftUnscored}"`, '"kind":"enter"'],
    // Game 4 is theirs too, but two days ahead: not offered before its day (S-70).
    [liveGame, unassignedGame, game(4)],
  ],
  // A game of tomorrow is not offered today, to its scorekeeper either (S-70).
  [
    'scorekeeper',
    `/api/v1/leagues/${northValley}/scoring?games=${unassignedGame}`,
    200,
    ['{"games":[]}'],
    [unassignedGame],
  ],
  [
    'clubAdmin',
    '/quiet-pines/admin/teams',
    200,
    [adminLink('quiet-pines', 'teams'), adminLink('quiet-pines', 'registration'), 'Lions'],
    [adminLink('quiet-pines', 'people')],
  ],
  ['otherAdmin', '/still-waters/admin', 200, [adminLink('still-waters', 'settings')]],
  // Step 2.192: the empty league to start from. Its Teams and Schedule open on its one
  // current season, which holds nothing yet, and each says what to do first.
  [
    'owner',
    '/still-waters/admin/teams',
    200,
    ['Teams of First Season', 'No teams yet.', 'Add a team'],
  ],
  [
    'owner',
    '/still-waters/admin/schedule',
    200,
    [
      adminLink('still-waters', 'schedule'),
      'Season: First Season',
      'This season has no rounds yet.',
      'Add the first one here, then add its games.',
    ],
  ],
  ['scheduler', '/reed-marsh', 404, [notFound]],
  // The empty league starts live (step 2.194), so a visitor reads its home page.
  ['visitor', '/still-waters', 200, ['Still Waters League']],
  ['registrar', '/closed-gate', 404, [notFound]],
  ['visitor', '/closed-gate', 404, [notFound]],
  ['owner', '/closed-gate/admin', 200, ['This league has been taken down.']],
  ['scheduler', '/closed-gate', 404, [notFound]],
  ['visitor', '/old-meadow/standings', 200, ['This league is archived.']],
  // A scorekeeper who still holds the role in the archived league is told so, with a way
  // back, not "no access" (step 2.33); someone with no role there still gets "no access".
  [
    'scorekeeper',
    `/old-meadow/score/${liveGame}`,
    200,
    ['This league is archived, so its games cannot be scored or changed.', 'Back to your games'],
    [noAccess, 'Bears at Hawks'],
  ],
  [
    'scorekeeper',
    '/old-meadow/admin',
    200,
    ['Your games', 'This league is archived, so its games cannot be scored or changed.'],
    [noAccess],
  ],
  ['coach', `/old-meadow/score/${liveGame}`, 403, [noAccess]],
  ['visitor', '/nobody-has-this', 404, [notFound]],
  ['visitor', '/binned-league', 404, [notFound]],
  ['visitor', '/north-vale/schedule', 308, [], [], '/north-valley/schedule'],
  ['visitor', '/North-Valley', 308, [], [], '/north-valley'],
  ['visitor', '/Account', 308, [], [], '/account'],
  ['visitor', '/quiet-pine/admin', 404, [notFound]],
  ['otherAdmin', '/quiet-pine/admin', 404, [notFound]],
  ['scheduler', '/quiet-pine/admin', 308, [], [], '/quiet-pines/admin'],
  ['owner', '/quiet-pine/admin', 308, [], [], '/quiet-pines/admin'],
];

// Sent with every answer, refusals and forwards included (apps/web/next.config.ts).
const securityHeaders = {
  'x-frame-options': 'DENY',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

/**
 * The script policy every answer the proxy handles carries (T-79, record 081): scripts only
 * from our own address or with the answer's own nonce, no plugins, no <base>, no frames, and
 * never in another site's frame; and since step 2.235 (T-983) everything else only from our
 * own address, styles inline too, pictures from memory too, and forms posting only to us. The nonce is 18 random bytes, written as 24 characters.
 */
const scriptPolicy =
  /^default-src 'self'; script-src 'self' 'nonce-([A-Za-z0-9+/]{24})'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; form-action 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'none'$/;

/** A kept logo's own policy (proxy.ts, T-838): nothing loads, framed by nobody, sandboxed. */
const logoPolicy = "default-src 'none'; frame-ancestors 'none'; sandbox";

/** Every nonce an answer has carried: none may come twice (security-headers.ts, newNonce). */
const noncesSeen = new Set();

/**
 * What is wrong with one answer's script policy: not the policy above, a nonce an earlier
 * answer had, or a page with a script that does not carry the answer's own nonce (it would
 * not run). Every <script> of a page is counted, inline or not.
 */
function policyProblems(label, response, text) {
  const policy = response.headers.get('content-security-policy') ?? '';
  // A logo's address (step 2.274, T-838) carries the logo's own policy, stricter than the
  // pages' (no script at all), found or not: exactly that policy, and no script in it.
  if (/ \/[a-z0-9-]+\/logos\/[^/?#]+$/.test(label)) {
    return policy === logoPolicy && !/<script\b/i.test(text)
      ? []
      : [`${label}: content-security-policy is "${policy}", not the logo's own`];
  }
  const nonce = scriptPolicy.exec(policy)?.[1];
  if (nonce === undefined) return [`${label}: content-security-policy is "${policy}"`];
  const found = [];
  if (noncesSeen.has(nonce)) found.push(`${label}: a nonce came twice`);
  noncesSeen.add(nonce);
  if ((response.headers.get('content-type') ?? '').includes('text/html')) {
    for (const [tag] of text.matchAll(/<script\b[^>]*>/g)) {
      if (!tag.includes(` nonce="${nonce}"`)) found.push(`${label}: a script without its nonce`);
    }
  }
  return found;
}

/**
 * An answer's text with its own nonce, the one random part of it, put in one place, so two
 * answers can be compared byte for byte: only after checking that the header's nonce is the
 * one every script of the page carries, so nothing else is hidden by it.
 */
function oneNonce(headers, body, found, label) {
  const nonce = /'nonce-([A-Za-z0-9+/=]+)'/.exec(headers)?.[1];
  const inBody = [...body.matchAll(/ nonce="([^"]*)"/g)].map((m) => m[1]);
  if (nonce === undefined || inBody.some((n) => n !== nonce)) {
    found.push(`${label}: its scripts do not all carry the nonce of its policy`);
  }
  const same = (text) => (nonce === undefined ? text : text.replaceAll(nonce, '{nonce}'));
  return { headers: same(headers), body: same(body) };
}

/** [who, address asked, address header the browser sends]: all must be "not found". */
const spoofs = [
  ['visitor', '/quiet-pines', '/north-valley'],
  ['visitor', '/faviconxico', '/north-valley'],
  ['owner', '/faviconxico/admin', '/north-valley/admin'],
  ['owner', '/favicon-ico/admin/settings', '/quiet-pines/admin/settings'],
];

/**
 * Nothing personal is ever cached (T-66, step 2.26): every page, for every kind of person in
 * `cases` (a visitor included, since the page a visitor gets carries the account button that
 * a signed-in person's would fill), answers `private` and `no-store` and carries no cache
 * label, so no shared cache in front of the site keeps it. Only the game snapshot and the
 * two stylesheets may be shared (checkSnapshotCache below, checkStylesheets).
 */
function keptByOthers(label, response) {
  const kept = response.headers.get('cache-control') ?? '';
  const problems = [];
  if (!/\bprivate\b/.test(kept) || !/\bno-store\b/.test(kept) || /public|s-maxage/.test(kept))
    problems.push(`${label}: cache-control "${kept}" may let a shared cache keep it`);
  if (response.headers.has('cache-tag')) problems.push(`${label}: carries a cache label`);
  return problems;
}

const failures = [];

// The shell's own settings never reach the servers (T-201): made-up stand-ins for real
// ones are put in this script's own environment, and none of them may arrive.
const shellOnly = {
  DATABASE_URL: 'postgres://shell-made-up:shell-made-up@localhost:1/nowhere',
  RESEND_API_KEY: 're_shell_made_up',
  STRIPE_SECRET_KEY: 'sk_shell_made_up',
  STRIPE_WEBHOOK_SECRET: 'whsec_shell_made_up',
  SESSION_SECRET: 'shell-made-up-session-secret-0123456789',
  PGHOST: 'shell-made-up.example.test',
};
Object.assign(process.env, shellOnly);
const arrived = spawnSync(
  process.execPath,
  ['-e', 'process.stdout.write(JSON.stringify(Object.keys(process.env)))'],
  { env: serverEnvironment({}), encoding: 'utf8' },
);
const arrivedNames = arrived.status === 0 ? JSON.parse(arrived.stdout) : null;
if (arrivedNames === null) {
  failures.push('could not read the environment the servers start with');
} else {
  for (const name of Object.keys(shellOnly)) {
    if (arrivedNames.includes(name)) failures.push(`the shell's ${name} reaches the servers`);
  }
}

if (!process.argv.includes('--no-build')) await run(['build'], { APP_ENV: 'test' });

const port = await freePort();
const origin = `http://localhost:${port}`;
// The made-up world's clock starts at noon in the league's zone on its today (LOCAL_NOW,
// T-404), so every game this check names is as the world dates it from that clock (game 1
// tonight not started yet, game 2 under way, game 5 played this morning) whatever the hour
// or day it is run; `--now=<UTC time>` starts it there instead.
const worldNow = worldAtNoon();
const server = start(['start', '--port', String(port)], {
  APP_ENV: 'test',
  PUBLIC_BASE_URL: origin,
  LOCAL_NOW: worldNow,
});
try {
  await waitFor(`${origin}/`, server);
  for (const [who, address, status, must = [], mustNot = [], to, extraCookie] of cases) {
    const sent = [who === 'visitor' ? '' : `srl_session=${tokens[who]}`, extraCookie ?? ''];
    const headers = sent.some((c) => c !== '')
      ? { cookie: sent.filter((c) => c !== '').join('; ') }
      : {};
    const response = await fetch(origin + address, { headers, redirect: 'manual' });
    const text = await response.text();
    const label = `${who} ${address}`;
    if (response.status !== status)
      failures.push(`${label}: status ${response.status}, not ${status}`);
    for (const words of must) {
      if (typeof words !== 'string') {
        const problem = words.problem(text);
        if (problem !== undefined) failures.push(`${label}: ${words.label}: ${problem}`);
      } else if (!text.includes(words)) failures.push(`${label}: no "${words}"`);
    }
    for (const words of mustNot) {
      if (typeof words !== 'string') {
        const problem = words.problem(text);
        if (problem !== undefined) failures.push(`${label}: ${words.label}: ${problem}`);
      } else if (text.includes(words)) failures.push(`${label}: has "${words}"`);
    }
    for (const [name, usual] of Object.entries(securityHeaders)) {
      // The accept page keeps its referrer to this site (record 086, T-288).
      const value =
        name === 'referrer-policy' && address.endsWith('/invitation') ? 'same-origin' : usual;
      if (response.headers.get(name) !== value) failures.push(`${label}: ${name} not "${value}"`);
    }
    failures.push(...policyProblems(label, response, text));
    if (!response.headers.get('permissions-policy')?.includes('camera=()')) {
      failures.push(`${label}: no permissions-policy`);
    }
    failures.push(...keptByOthers(label, response));
    if (to !== undefined) {
      const location = response.headers.get('location') ?? '';
      if (new URL(location, origin).pathname + new URL(location, origin).search !== to) {
        failures.push(`${label}: forwards to "${location}", not "${to}"`);
      }
    }
  }
  // The address the pages see is the one that arrived, whatever header the browser
  // sends: also at addresses that look like the icon, which the proxy skips.
  for (const [who, address, header] of spoofs) {
    const headers = { 'x-srleagues-path': header };
    if (who !== 'visitor') headers.cookie = `srl_session=${tokens[who]}`;
    const spoofed = await fetch(origin + address, { headers, redirect: 'manual' });
    if (spoofed.status !== 404) {
      failures.push(`${who} ${address}: a sent address header was believed (${spoofed.status})`);
    }
  }
  // An invitation's address is never passed on to another site (record 023).
  const invitation = await fetch(`${origin}/north-valley/invitation/made-up-token`, {
    redirect: 'manual',
  });
  if (invitation.headers.get('referrer-policy') !== 'no-referrer') {
    failures.push(
      `an invitation address sends referrer-policy "${invitation.headers.get('referrer-policy')}"`,
    );
  }
  // The link holds its token in a cookie and forwards to an address with no secret in it
  // (step 2.97, record 086, T-288): never kept by a cache, and the token is in no log.
  if (!(invitation.headers.get('cache-control') ?? '').includes('no-store')) {
    failures.push(
      `an invitation address sends cache-control "${invitation.headers.get('cache-control')}"`,
    );
  }
  if (
    invitation.status !== 303 ||
    new URL(invitation.headers.get('location') ?? '', origin).pathname !==
      '/north-valley/invitation'
  ) {
    failures.push(
      `an invitation address answers ${invitation.status} to "${invitation.headers.get('location')}"`,
    );
  }
  const held = invitation.headers.get('set-cookie') ?? '';
  if (
    !/srl_invitation=/.test(held) ||
    !/HttpOnly/i.test(held) ||
    !/Path=\/north-valley\/invitation/i.test(held)
  ) {
    failures.push(`an invitation address holds its token as "${held.replace(/=[^;]*/, '=…')}"`);
  }
  const accept = await fetch(`${origin}/north-valley/invitation`, {
    redirect: 'manual',
    headers: { cookie: `srl_invitation=${heldMadeUpToken}` },
  });
  await accept.text();
  if (!(accept.headers.get('cache-control') ?? '').includes('no-store')) {
    failures.push(`the accept page sends cache-control "${accept.headers.get('cache-control')}"`);
  }
  if (!['no-referrer', 'same-origin'].includes(accept.headers.get('referrer-policy') ?? '')) {
    failures.push(
      `the accept page sends referrer-policy "${accept.headers.get('referrer-policy')}"`,
    );
  }
  if (server.output().includes('made-up-token') || server.output().includes(heldMadeUpToken)) {
    failures.push('an invitation token was written to the server log');
  }
  failures.push(...(await sameAsNoLeague(origin)));
  failures.push(...(await signedInSameAsVisitor(origin)));
  failures.push(...(await scoringSameAsNoLeague(origin)));
  failures.push(...(await everyWaySameAsNoLeague(origin)));
  failures.push(...(await checkSnapshotCache(origin)));
  failures.push(...(await checkStaffNumbers(origin)));
  failures.push(...(await checkStylesheets(origin)));
  failures.push(...(await checkScriptPolicy(origin)));
  failures.push(...(await checkSignIn(origin)));
  failures.push(...(await checkTeams(origin)));
  failures.push(...(await checkSettings(origin)));
  failures.push(...(await checkSiteMarks(origin)));
  failures.push(...(await checkOtherHosts(port)));
} finally {
  server.child.kill();
}

// Staging, and since step 2.96 production too, with a database that answers nobody: the app
// must refuse to start, so in neither mode does any page answer, the local-only pages of
// step 2.96 among them (that they answer there as an unknown address is
// apps/web/src/server/local-only.test.ts).
for (const appEnv of ['staging', 'production']) {
  const deployed = start(['start', '--port', String(await freePort())], {
    APP_ENV: appEnv,
    PUBLIC_BASE_URL: `https://${appEnv}.example.test`,
    // Required in staging and production (config-schema.ts), so the settings check passes
    // and the database is reached. All made up: the address answers nobody on this
    // computer. A host name, as staging refuses an IP address as the host (record 055).
    TRUSTED_PROXY: 'one',
    PLATFORM_DATABASE_URL: 'postgres://made-up:made-up-password@localhost:1/nowhere',
    SUPABASE_URL: 'http://localhost:54321',
    SUPABASE_SECRET_KEY: 'made-up-supabase-secret-key',
    // Production needs Turnstile's keys; staging is left without them, so its bot check is
    // off and start-up says so (T-270, record 081).
    ...(appEnv === 'production'
      ? {
          RESEND_API_KEY: 'made-up-resend-key',
          TURNSTILE_SITE_KEY: 'made-up-turnstile-site-key',
          TURNSTILE_SECRET_KEY: 'made-up-turnstile-secret-key',
        }
      : {}),
  });
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      deployed.child.kill();
      resolve('still running');
    }, 60_000);
    deployed.child.on('exit', (exitCode) => {
      clearTimeout(timer);
      resolve(exitCode);
    });
  });
  if (code === 0 || code === 'still running') {
    failures.push(`${appEnv} with an unreachable database did not refuse to start (${code})`);
  } else if (!deployed.output().includes('the database could not be reached')) {
    failures.push(
      `${appEnv} refused to start without saying why:\n${deployed.output()}${whichFileNodeRefused(deployed.output())}`,
    );
  } else if (deployed.output().includes('made-up-password')) {
    failures.push(`the ${appEnv} refusal printed the database address`);
  } else if (deployed.output().includes('made-up-supabase-secret-key')) {
    failures.push(`the ${appEnv} refusal printed SUPABASE_SECRET_KEY`);
  } else if (deployed.output().includes('made-up-resend-key')) {
    failures.push(`the ${appEnv} refusal printed RESEND_API_KEY`);
  } else if (deployed.output().includes('made-up-turnstile-secret-key')) {
    failures.push(`the ${appEnv} refusal printed TURNSTILE_SECRET_KEY`);
  } else if (deployed.output().includes('The bot check is off') !== (appEnv === 'staging')) {
    failures.push(
      `${appEnv} ${appEnv === 'staging' ? 'did not say' : 'said'} its bot check is off`,
    );
  }
}

if (failures.length > 0) {
  console.error(`Web shell check failed:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `Web shell check passed: ${cases.length + spoofs.length + 7} checks against the built server.`,
);

// When Node refused a TypeScript file it was to run itself, the server prints only
// "… is not supported in strip-only mode", naming no file (step 2.149). Then the
// structure rule that puts the same files through Node's own stripper names it.
function whichFileNodeRefused(output) {
  if (!/strip-only mode|ERR_(?:UNSUPPORTED|INVALID)_TYPESCRIPT_SYNTAX/.test(output)) return '';
  const { violations } = checkStructure(root, { only: ['NODE-TS'] });
  if (violations.length === 0) {
    return '\n  Node refused a TypeScript file, but the NODE-TS structure rule finds none: the file is reached some other way.';
  }
  return `\n  The file Node refused:\n${violations.map((v) => `    ${formatViolation(v)}`).join('\n')}`;
}

function serverEnvironment(env) {
  const clean = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && runOnly.includes(name.toUpperCase())) clean[name] = value;
  }
  return { ...clean, NEXT_TELEMETRY_DISABLED: '1', ...madeUp, ...env };
}

function start(args, env) {
  let output = '';
  // Next.js itself, not scripts/web.mjs, so stopping it stops the server. On the made-up
  // stand-in, on this computer's loopback address only (web-listen.mjs).
  const environment = serverEnvironment(env);
  const child = spawn(process.execPath, [nextBin, ...withLoopback(args, environment)], {
    cwd: app,
    env: environment,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  return { child, output: () => output };
}

function run(args, env) {
  return new Promise((resolve, reject) => {
    const { child, output } = start(args, env);
    child.on('exit', (exitCode) =>
      exitCode === 0 ? resolve() : reject(new Error(`next ${args[0]} failed:\n${output()}`)),
    );
  });
}

async function waitFor(url, server) {
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    if (server.child.exitCode !== null) {
      throw new Error(
        `the server stopped:\n${server.output()}${whichFileNodeRefused(server.output())}`,
      );
    }
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error(`the server did not answer within a minute:\n${server.output()}`);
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

/**
 * A page as the browser ends up with it, whatever the timing of the stream. Next.js
 * sends the page's data in `self.__next_f.push` pieces as each part is ready, so how
 * the data is cut into pieces, and the order its numbered rows arrive in, depend on
 * how busy the server was. The markup outside those pieces is kept as sent; the data
 * is joined back together and its rows put in order. Every byte is still compared.
 */
function settle(body) {
  const pieces = [];
  const markup = body.replace(
    /<script(?: nonce="[^"]*")?>self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)<\/script>/g,
    (_, piece) => {
      pieces.push(JSON.parse(piece));
      return '';
    },
  );
  const rows = pieces.join('').split('\n').filter(Boolean).sort().join('\n');
  return { markup, rows };
}

/** Where two texts first part, for the report. */
function firstDifference(a, b) {
  let at = 0;
  while (at < a.length && a[at] === b[at]) at += 1;
  const from = Math.max(0, at - 60);
  return `at ${at}: "${a.slice(from, at + 80)}" / "${b.slice(from, at + 80)}"`;
}

/**
 * Step 2.176 part 3 (T-997): a public league page is the same answer for everyone, so a cache
 * in front of the app may keep it (T5 §4, record 066). Every public page of the first league
 * (publicPageOf's routes, refusal-status.ts, but "my", which is the person's), asked by a
 * visitor, the owner, a league admin and a coach: the same status, the same headers but the
 * date and the length, and the same markup and page data, in the same order, byte for byte,
 * once the answer's own nonce (and a live game's send time) is put in one place. The signed-in parts come from the private
 * reads after the page (account-menu, my-team, staff-numbers). A player's page is asked by
 * the admin too (record 066: an admin's copy must never be the one kept). An address that
 * answers "not found" in the made-up league is not a page to keep and is only checked to be
 * one (`notInMadeUpLeague`), so the list stays honest.
 */
function settleInOrder(body) {
  const pieces = [];
  const markup = body.replace(
    /<script(?: nonce="[^"]*")?>self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)<\/script>/g,
    (_, piece) => {
      pieces.push(JSON.parse(piece));
      return '';
    },
  );
  // A live game's snapshot says when it was sent (`sentAt`, the live feed's clock): it differs
  // between two visitors as much as between a visitor and the owner, so it is put in one place.
  return { markup, rows: pieces.join('').replace(/"sentAt":\d+/g, '"sentAt":{time}') };
}

async function signedInSameAsVisitor(origin) {
  const notInMadeUpLeague = ['/about', '/awards', '/rules', '/sponsors'];
  const found = [];
  const ask = async (who, address) => {
    const response = await fetch(`${origin}/north-valley${address}`, {
      headers: who === 'visitor' ? {} : { cookie: `srl_session=${tokens[who]}` },
      redirect: 'manual',
    });
    const headers = [...response.headers]
      .filter(([header]) => !['date', 'content-length'].includes(header))
      .map(([header, value]) => `${header}: ${value}`)
      .join('\n');
    const body = await response.text();
    return { status: response.status, ...oneNonce(headers, body, found, `${who} at ${address}`) };
  };
  const stats = await ask('visitor', '/stats');
  const player = /href="\/north-valley\/players\/([A-Za-z0-9_-]{22})"/.exec(stats.body)?.[1];
  if (player === undefined) found.push('no player page is linked from the stats page');
  const pages = [
    '',
    `/games/${liveGame}`,
    `/players/${player}`,
    '/schedule',
    '/standings',
    '/stats',
    '/teams',
    '/teams/herons',
  ];
  for (const address of notInMadeUpLeague) {
    const answer = await ask('visitor', address);
    if (answer.status !== 404) {
      found.push(`/north-valley${address} answers ${answer.status}: compare it, not skip it`);
    }
  }
  for (const address of pages) {
    const visitor = await ask('visitor', address);
    const v = settleInOrder(visitor.body);
    if (visitor.status !== 200) found.push(`a visitor at ${address} is answered ${visitor.status}`);
    if (v.rows === '') found.push(`a visitor at ${address}: the page carries no page data`);
    for (const who of ['owner', 'admin', 'coach']) {
      const at = `${who} at /north-valley${address}`;
      const other = await ask(who, address);
      if (other.status !== visitor.status) {
        found.push(`${at}: answers ${other.status}, a visitor ${visitor.status}`);
      }
      if (other.headers !== visitor.headers) {
        found.push(
          `${at}: headers differ from a visitor's:\n${other.headers}\n---\n${visitor.headers}`,
        );
      }
      const o = settleInOrder(other.body);
      if (o.markup !== v.markup) {
        found.push(`${at}: markup differs from a visitor's ${firstDifference(o.markup, v.markup)}`);
      }
      if (o.rows !== v.rows) {
        found.push(`${at}: page data differs from a visitor's ${firstDifference(o.rows, v.rows)}`);
      }
    }
  }
  return found;
}

/**
 * A league hidden from someone is "not found" for them, exactly the answer for a name
 * nobody has (U-9, steps 2.87 and 2.157): the same status, headers, markup and page data,
 * once each name is put in the same place. Only the date, the length and how the stream
 * happened to be cut (settle above) may differ. Asked by each kind of person, at the
 * admin's home, two admin areas, the league's home, a game's scoring address and three
 * addresses whose "not found" is a page's own (a team, no page, no admin area), for each
 * league hidden from them: a draft, a suspended league, a league in the bin, and another
 * league's draft. The refusal Next.js draws into every page names the person signed in, so
 * this also proves it says nothing more of a hidden league than of no league at all.
 */
async function sameAsNoLeague(origin) {
  const ask = async (who, name, rest) => {
    const response = await fetch(`${origin}/${name}${rest}`, {
      headers: who === 'visitor' ? {} : { cookie: `srl_session=${tokens[who]}` },
      redirect: 'manual',
    });
    const headers = [...response.headers]
      .filter(([header]) => !['date', 'content-length'].includes(header))
      .map(([header, value]) => `${header}: ${value.replaceAll(name, '{name}')}`)
      .join('\n');
    const body = (await response.text()).replaceAll(name, '{name}');
    return {
      status: response.status,
      ...oneNonce(headers, body, found, `${who} at /${name}${rest}`),
    };
  };
  // Who may not see which (stand-in-ports.ts): the coach holds a coach's place in the
  // draft, which is not an area of its admin; the scheduler holds the draft and the first
  // league; another league's admin holds the empty league only; no one but the owner
  // holds the second draft (Reed Marsh).
  const hiddenFrom = {
    visitor: ['quiet-pines', 'closed-gate', 'binned-league', 'reed-marsh'],
    stranger: ['quiet-pines', 'closed-gate', 'binned-league', 'reed-marsh'],
    coach: ['quiet-pines', 'closed-gate', 'reed-marsh'],
    scheduler: ['closed-gate', 'binned-league', 'reed-marsh'],
    otherAdmin: ['quiet-pines', 'closed-gate', 'binned-league', 'reed-marsh'],
  };
  // Step 2.217 part 3 (T-992): a page's own "not found" under a shown league is asked for by
  // the proxy; under a hidden one it must still answer as under no league.
  const addresses = [
    '/admin',
    '/admin/people',
    '/admin/games',
    '',
    `/score/${liveGame}`,
    '/teams/falcons',
    '/no-such-page',
    '/admin/no-such-area',
  ];
  const found = [];
  for (const [who, hidden] of Object.entries(hiddenFrom)) {
    for (const rest of addresses) {
      const nobody = await ask(who, 'nobody-has-this', rest);
      const b = settle(nobody.body);
      for (const name of hidden) {
        const at = `${who} at /${name}${rest}`;
        const league = await ask(who, name, rest);
        if (league.status !== 404 || nobody.status !== 404) {
          found.push(`${at}: answers ${league.status}, no league ${nobody.status}, not 404`);
        }
        if (league.headers !== nobody.headers) {
          found.push(
            `${at}: headers differ from no league's:\n${league.headers}\n---\n${nobody.headers}`,
          );
        }
        const a = settle(league.body);
        if (a.rows === '' || b.rows === '')
          found.push(`${at}: a not-found page carries no page data`);
        if (a.markup !== b.markup) {
          found.push(
            `${at}: markup differs from no league's ${firstDifference(a.markup, b.markup)}`,
          );
        }
        if (a.rows !== b.rows) {
          found.push(
            `${at}: page data differs from no league's ${firstDifference(a.rows, b.rows)}`,
          );
        }
      }
    }
  }
  return found;
}

/**
 * The script policy and HTTPS on the answers the cases above do not reach (T-79, record
 * 081): the static files and the two stylesheets, which the proxy never sees (the fixed
 * policy: no nonce, so nothing inline runs), the live feed, which must still stream, a
 * form's answer, the plain page for a request passed on by another server, and a request
 * that brings a policy of its own with a nonce it chose, which must be thrown away.
 */
async function checkScriptPolicy(origin) {
  const found = [];
  const fixed =
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; form-action 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'none'";
  const https = securityHeaders['strict-transport-security'];
  const home = await (await fetch(`${origin}/north-valley`)).text();
  const chunk = /<script src="(\/_next\/static\/[^"]+\.js)"/.exec(home)?.[1];
  if (chunk === undefined) found.push('no script file named in a page');
  for (const address of [
    chunk ?? '/_next/static/none.js',
    '/display.css',
    '/standalone.css',
    '/favicon.ico',
    '/_next/static/none.js',
  ]) {
    const response = await fetch(origin + address, { redirect: 'manual' });
    await response.arrayBuffer();
    if (response.headers.get('content-security-policy') !== fixed) {
      found.push(
        `${address}: content-security-policy "${response.headers.get('content-security-policy')}"`,
      );
    }
    if (response.headers.get('strict-transport-security') !== https) {
      found.push(`${address}: no strict-transport-security`);
    }
  }
  // The live feed still streams: its first bytes arrive, with the policy and HTTPS on it.
  const channel = encodeURIComponent(`league:${northValley}:game:${liveGame}`);
  const stop = new AbortController();
  const live = await fetch(`${origin}/api/v1/live?channel=${channel}`, { signal: stop.signal });
  found.push(...policyProblems('the live feed', live, ''));
  if (live.headers.get('strict-transport-security') !== https)
    found.push('the live feed: no strict-transport-security');
  if (
    live.status !== 200 ||
    !(live.headers.get('content-type') ?? '').includes('text/event-stream')
  ) {
    found.push(`the live feed answers ${live.status} ${live.headers.get('content-type')}`);
  } else {
    const first = await Promise.race([
      live.body
        .getReader()
        .read()
        .then(() => 'streamed'),
      new Promise((resolve) => setTimeout(() => resolve('nothing in 20 seconds'), 20_000)),
    ]);
    if (first !== 'streamed') found.push(`the live feed sent ${first}`);
  }
  stop.abort();
  // A request passed on by another server gets the plain page, which has no script: the
  // fixed policy, and HTTPS.
  const passedOn = await fetch(`${origin}/north-valley`, { headers: { via: '1.1 a-proxy' } });
  await passedOn.text();
  if (passedOn.status !== 421 || passedOn.headers.get('content-security-policy') !== fixed) {
    found.push(
      `the page for a request passed on: ${passedOn.status}, "${passedOn.headers.get('content-security-policy')}"`,
    );
  }
  if (passedOn.headers.get('strict-transport-security') !== https)
    found.push('the page for a request passed on: no strict-transport-security');
  // A policy the browser sends, with a nonce it chose, is replaced: its nonce is on nothing.
  const chosen = 'AAAAAAAAAAAAAAAAAAAAAAAA';
  const brought = await fetch(`${origin}/north-valley`, {
    headers: { 'content-security-policy': `script-src 'nonce-${chosen}'` },
  });
  const broughtPage = await brought.text();
  found.push(...policyProblems('a page asked with a policy of its own', brought, broughtPage));
  if (
    broughtPage.includes(chosen) ||
    (brought.headers.get('content-security-policy') ?? '').includes(chosen)
  ) {
    found.push('a nonce the browser chose was used');
  }
  return found;
}

/**
 * Step 2.46's signed-in read of the numbers a page keeps from the public (GET
 * /api/v1/leagues/{leagueId}/staff-numbers, T-287, record 085), as every kind of person.
 * The Owls keep their players' numbers to their staff. The statistics page and the Owls'
 * page, as a visitor gets them, each carry the one address to ask (and the Falcons' page,
 * with nothing kept back, carries none). Asked there, the Owls' coach and the league's owner
 * get the Owls' players with the note that they are not public; a visitor, a signed-in
 * stranger, another team's coach, a scheduler and another league's admin all get the one
 * answer `{"more":null}`, so it never says numbers are kept from them. Every answer is
 * private and no-store.
 */
async function checkStaffNumbers(origin) {
  const found = [];
  const addressIn = (html) =>
    html
      .replaceAll('\\u0026', '&')
      .replaceAll('&amp;', '&')
      .match(/\/api\/v1\/leagues\/[0-9a-f-]{36}\/staff-numbers\?[a-z0-9=&-]+/)?.[0];
  const pageOf = async (address) => (await fetch(origin + address)).text();
  const falcons = addressIn(await pageOf('/north-valley/teams/falcons'));
  if (falcons !== undefined) found.push(`the Falcons' page asks for staff numbers: ${falcons}`);
  for (const page of ['/north-valley/stats', '/north-valley/teams/owls']) {
    const address = addressIn(await pageOf(page));
    if (address === undefined) {
      found.push(`${page} carries no staff numbers address`);
      continue;
    }
    if (/castellanos|brooks/i.test(address)) found.push(`${page}'s address names a player`);
    const nothing = ['visitor', 'stranger', 'coach', 'scheduler', 'otherAdmin'];
    for (const who of [...nothing, 'teamCoach', 'owner']) {
      const answer = await fetch(origin + address, {
        headers: who === 'visitor' ? {} : { cookie: `srl_session=${tokens[who]}` },
      });
      const body = await answer.text();
      const label = `${who}'s staff numbers for ${page}`;
      if (answer.status !== 200) found.push(`${label}: status ${answer.status}`);
      if (answer.headers.get('cache-control') !== 'private, no-store')
        found.push(`${label}: cache-control ${answer.headers.get('cache-control')}`);
      if (nothing.includes(who)) {
        if (body !== '{"more":null}')
          found.push(`${label} is not "nothing more": ${body.slice(0, 120)}`);
      } else if (
        !body.includes('Jordan Castellanos') ||
        !body.includes('Not public: shown to you as staff')
      ) {
        found.push(`${label} lacks the Owls' players or the note: ${body.slice(0, 120)}`);
      }
    }
  }
  return found;
}

/**
 * Step 2.153's read of a page's buttons (GET /api/v1/leagues/{leagueId}/scoring) answers a
 * league its visitor may not see, a draft or a suspended one, exactly as a league that does
 * not exist or is in the bin (U-9): for a visitor, a signed-in stranger, another league's
 * admin and another league's scorekeeper, the answers for the leagues each may not see are
 * compared with no league's, status, body and every header but the date and the length.
 * The draft league's owner gets the ordinary answer.
 */
/**
 * The game snapshot is the one league answer a shared cache keeps (T-119, step 2.26): to a
 * visitor of a live league, for 2 seconds, labeled with its league and its game so a final
 * clears it. To anyone carrying a sign-in cookie it is private and unlabeled.
 */
async function checkSnapshotCache(origin) {
  const problems = [];
  const address = `${origin}/api/v1/leagues/${northValley}/games/${liveGame}/snapshot`;
  const visitor = await fetch(address);
  await visitor.text();
  const shared = visitor.headers.get('cache-control');
  if (shared !== 'public, max-age=0, s-maxage=2')
    problems.push(`a visitor's snapshot is sent with cache-control "${shared}"`);
  const labels = visitor.headers.get('cache-tag');
  if (labels !== `league:${northValley},league:${northValley}:game:${liveGame}`)
    problems.push(`a visitor's snapshot is labeled "${labels}"`);
  // Step 2.60, record 107: no league JSON answer is indexed (league-api-route.ts sets it in
  // every mode; here the test copy's proxy sets it too, so league-api-route.test.ts is
  // what shows production's).
  const robots = visitor.headers.get('x-robots-tag');
  if (robots !== 'noindex') problems.push(`a visitor's snapshot has x-robots-tag "${robots}"`);
  for (const who of ['owner', 'stranger']) {
    const answer = await fetch(address, { headers: { cookie: `srl_session=${tokens[who]}` } });
    await answer.text();
    problems.push(...keptByOthers(`the ${who}'s snapshot`, answer));
  }
  return problems;
}

async function scoringSameAsNoLeague(origin) {
  const leagueOf = (n) => `01900000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
  const leagues = {
    'no league': leagueOf(0xfffff),
    'in the bin': leagueOf(6),
    draft: leagueOf(3),
    suspended: leagueOf(5),
    // Reed Marsh; Still Waters (7), the empty league, starts live (step 2.194).
    'another draft': leagueOf(8),
  };
  // Who may not see which: another league's admin holds the empty league only; no one
  // but the owner holds the other draft; another league's scorekeeper holds north-valley,
  // the draft and the archived league (stand-in-ports.ts).
  const hiddenFrom = {
    visitor: ['draft', 'another draft', 'suspended'],
    stranger: ['draft', 'another draft', 'suspended'],
    otherAdmin: ['draft', 'another draft', 'suspended'],
    scorekeeper: ['another draft', 'suspended'],
  };
  const ask = async (who, leagueId) => {
    const response = await fetch(
      `${origin}/api/v1/leagues/${leagueId}/scoring?games=${liveGame},${unassignedGame}`,
      {
        headers: who === 'visitor' ? {} : { cookie: `srl_session=${tokens[who]}` },
        redirect: 'manual',
      },
    );
    const headers = [...response.headers]
      .filter(([header]) => !['date', 'content-length'].includes(header))
      .map(([header, value]) => `${header}: ${value}`)
      .join('\n');
    const body = await response.text();
    return { status: response.status, ...oneNonce(headers, body, found, `${who} ${leagueId}`) };
  };
  const found = [];
  for (const [who, hidden] of Object.entries(hiddenFrom)) {
    const answers = [];
    for (const what of ['no league', 'in the bin', ...hidden]) {
      answers.push([what, await ask(who, leagues[what])]);
    }
    const [, first] = answers[0];
    if (first.status !== 404) found.push(`${who}'s scoring read of no league is ${first.status}`);
    for (const [what, answer] of answers.slice(1)) {
      if (JSON.stringify(answer) !== JSON.stringify(first)) {
        found.push(
          `${who}'s scoring read of a league ${what} differs from no league's:\n${JSON.stringify(answer)}\n---\n${JSON.stringify(first)}`,
        );
      }
    }
  }
  // And exactly as the other public read, the snapshot, answers a visitor of a hidden league.
  const snapshot = await fetch(
    `${origin}/api/v1/leagues/${leagues.draft}/games/${liveGame}/snapshot`,
    { redirect: 'manual' },
  );
  const snapshotAnswer = {
    status: snapshot.status,
    ...oneNonce(
      [...snapshot.headers]
        .filter(([header]) => !['date', 'content-length'].includes(header))
        .map(([header, value]) => `${header}: ${value}`)
        .join('\n'),
      await snapshot.text(),
      found,
      'the snapshot',
    ),
  };
  const scoringAnswer = await ask('visitor', leagues.draft);
  if (JSON.stringify(scoringAnswer) !== JSON.stringify(snapshotAnswer)) {
    found.push(
      `a visitor's scoring read of a draft differs from its snapshot:\n${JSON.stringify(scoringAnswer)}\n---\n${JSON.stringify(snapshotAnswer)}`,
    );
  }
  const owner = await ask('owner', leagues.draft);
  if (owner.status !== 200 || !/private, no-store/.test(owner.headers)) {
    found.push(`the draft league's owner's scoring read is ${owner.status}: ${owner.headers}`);
  }
  return found;
}

/**
 * Every way into a league answers a league hidden from someone byte for byte as one that
 * does not exist (step 2.223, U-9, T-449, T-453): a draft, a suspended and a binned league
 * against a missing short name of the same length (or an id no league has), as a visitor,
 * a signed-in stranger, another league's admin, a coach (who holds a coach's place in the
 * draft, no area of it) and a member (the Owls' coach, who holds a role on one team of the
 * live league only). Compared: every league page (settled as sameAsNoLeague's are), all
 * twelve league API routes by GET, POST and PUT (with `{}` and with a valid body), and both
 * "my team" actions (posted from the live league's team page with the league's short name
 * in the form): the status, every header but the date, and the body. A name is the same
 * length as its stand-in, so the length is compared too.
 */
async function everyWaySameAsNoLeague(origin) {
  const found = [];
  const leagueOf = (n) => `01900000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
  const hidden = [
    { what: 'draft', slug: 'quiet-pines', id: leagueOf(3) },
    { what: 'suspended', slug: 'closed-gate', id: leagueOf(5) },
    { what: 'in the bin', slug: 'binned-league', id: leagueOf(6) },
  ];
  const noSlugOf = (slug) => `nobody${'z'.repeat(slug.length - 6)}`;
  const noId = leagueOf(0xfffff);
  const people = ['visitor', 'stranger', 'otherAdmin', 'coach', 'teamCoach'];
  const cookieOf = (who) => (who === 'visitor' ? {} : { cookie: `srl_session=${tokens[who]}` });
  const said = async (response, name, label) => {
    const headers = [...response.headers]
      .filter(([header]) => header !== 'date')
      .map(([header, value]) => `${header}: ${value.replaceAll(name, '{name}')}`)
      .join('\n');
    const body = (await response.text()).replaceAll(name, '{name}');
    return { status: response.status, ...oneNonce(headers, body, found, label) };
  };
  const compare = (label, there, none, settled) => {
    if (there.status !== none.status) {
      found.push(`${label}: answers ${there.status}, no league ${none.status}`);
    }
    if (there.headers !== none.headers) {
      found.push(`${label}: headers differ:\n${there.headers}\n---\n${none.headers}`);
    }
    const a = settled ? settle(there.body) : { markup: there.body, rows: '' };
    const b = settled ? settle(none.body) : { markup: none.body, rows: '' };
    if (a.markup !== b.markup) found.push(`${label}: body ${firstDifference(a.markup, b.markup)}`);
    if (a.rows !== b.rows) found.push(`${label}: page data ${firstDifference(a.rows, b.rows)}`);
  };
  // Every page under app/[league] (the invitation page too), with made-up parts.
  const person = '01900000-0000-7000-8000-0000000000a3';
  const pages = [
    ...['', '/games/' + draftUnscored, '/my', '/schedule', '/standings', '/stats'],
    ...['/teams', '/teams/owls', '/no-such-page', '/invitation'],
    ...['/admin', '/admin/games', `/admin/games/${draftUnscored}`],
    ...[`/admin/games/${draftUnscored}/edit`, '/admin/games/scorekeepers', '/admin/people'],
    ...[`/admin/people/${person}`, '/admin/schedule', '/admin/schedule/import'],
    ...['/admin/schedule/venues', '/admin/season', '/admin/season/divisions'],
    ...['/admin/settings', '/admin/settings/activity', '/admin/settings/admins'],
    ...['/admin/settings/bin', '/admin/standings', '/admin/teams', '/admin/teams/owls'],
    ...['/admin/no-such-area', `/score/${draftUnscored}`, `/score/${draftUnscored}/upload`],
  ];
  const page = async (who, name, rest) =>
    said(
      await fetch(`${origin}/${name}${rest}`, { headers: cookieOf(who), redirect: 'manual' }),
      name,
      `${who} at /${name}${rest}`,
    );
  for (const who of people) {
    for (const rest of pages) {
      for (const { what, slug } of hidden) {
        const there = await page(who, slug, rest);
        const none = await page(who, noSlugOf(slug), rest);
        // The invitation page answers a missing league as any other (it is not gated: an
        // invitee must reach a draft league), so only the others must be "not found".
        if (none.status !== 404 && rest !== '/invitation') {
          found.push(`${who} at /{none}${rest}: answers ${none.status}`);
        }
        compare(`${who} at the ${what} league's ${rest || '/'}`, there, none, true);
      }
    }
  }
  // The invitation page with a token-shaped invitation cookie held (review M2): a hidden
  // league's held invitation is read, and so is a missing one's (T-449), so the answers
  // match, headers too. Three times each, as a header that comes with a slower answer
  // showed up only some of the time.
  const heldShaped = `srl_invitation=${'A'.repeat(43)}`;
  for (const who of people) {
    const cookie = [cookieOf(who).cookie, heldShaped].filter(Boolean).join('; ');
    const asked = async (name) =>
      said(
        await fetch(`${origin}/${name}/invitation`, { headers: { cookie }, redirect: 'manual' }),
        name,
        `${who} holding an invitation at /${name}/invitation`,
      );
    for (const { what, slug } of hidden) {
      for (let round = 1; round <= 3; round += 1) {
        const there = await asked(slug);
        const none = await asked(noSlugOf(slug));
        compare(
          `${who} holding an invitation at the ${what} league, try ${round}`,
          there,
          none,
          true,
        );
      }
    }
  }
  // All twelve league API routes, by each method, with nothing, `{}` and a valid body.
  const made = (n) => `01900000-0000-7000-8000-0000000d${n.toString(16).padStart(4, '0')}`;
  const valid = {
    commands: {
      protocolVersion: 1,
      sessionId: made(1),
      commands: [{ commandId: made(2), at: 1_700_000_000_000, input: { type: 'start' } }],
    },
    'not-started': { sequence: 0 },
    reopen: { requestId: made(3), reason: 'A made-up reason' },
    session: { type: 'open', deviceId: 'made-up-device' },
    format: { version: 0, format: null },
    copy: { copy: 'made-up copy' },
  };
  const routes = [
    ...['scoring', 'my-team', 'staff-numbers', 'account-menu'].map((end) => [end, end]),
    ...['commands', 'not-started', 'reopen', 'rosters', 'session', 'state', 'format', 'copy']
      .concat(['snapshot'])
      .map((end) => [end, `games/${draftUnscored}/${end}`]),
  ];
  const asks = [
    ['GET', undefined],
    ['POST', '{}'],
    ['POST', 'valid'],
    ['PUT', '{}'],
    ['PUT', 'valid'],
  ];
  const api = async (who, id, path, method, body, label) =>
    said(
      await fetch(`${origin}/api/v1/leagues/${id}/${path}`, {
        method,
        headers: {
          ...cookieOf(who),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body,
        redirect: 'manual',
      }),
      id,
      label,
    );
  for (const who of people) {
    for (const [end, path] of routes) {
      for (const [method, kind] of asks) {
        const body =
          kind === undefined ? undefined : kind === '{}' ? '{}' : JSON.stringify(valid[end] ?? {});
        const label = `${who}'s ${method} ${kind ?? ''} of …/${path}`;
        const none = await api(who, noId, path, method, body, label);
        // A crash on both sides alike is no proof (review L2): no league is "not found",
        // or 405 for a method the route does not answer at all (Next.js, before any code).
        if (none.status !== 404 && none.status !== 405) {
          found.push(`${label}, no league: answers ${none.status}`);
        }
        for (const { what, id } of hidden) {
          compare(`${label}, ${what}`, await api(who, id, path, method, body, label), none, false);
        }
      }
    }
  }
  // Both "my team" actions, from the youth league's Rockets page (it offers "my team"), naming the league in the form.
  const rockets = '/harbor-city/teams/rockets';
  const formOf = async (cookie, action) => {
    const html = await (await fetch(origin + rockets, { headers: { cookie } })).text();
    const form = new RegExp(
      `<form class="team-mine"[^>]*data-team-mine="${action}"[\\s\\S]*?</form>`,
    ).exec(html)?.[0];
    return form === undefined
      ? undefined
      : [...form.matchAll(/<input[^>]*>/g)].map(([input]) => [
          /name="([^"]*)"/.exec(input)?.[1] ?? '',
          (/value="([^"]*)"/.exec(input)?.[1] ?? '')
            .replaceAll('&quot;', '"')
            .replaceAll('&amp;', '&'),
        ]);
  };
  const mine = `srl_my_team_${harborCity}=rockets`;
  for (const [action, cookie] of [
    ['choose', ''],
    ['clear', mine],
  ]) {
    const fields = await formOf(cookie, action);
    if (fields === undefined || !fields.some(([name]) => name.startsWith('$ACTION'))) {
      found.push(`the Rockets' page has no "my team" form to ${action}`);
      continue;
    }
    const post = async (who, name) => {
      const body = new FormData();
      for (const [field, value] of fields) body.set(field, value);
      body.set('league', name);
      const sent = [cookie, cookieOf(who).cookie ?? ''].filter((c) => c !== '').join('; ');
      return said(
        await fetch(origin + rockets, {
          method: 'POST',
          body,
          headers: { origin, ...(sent === '' ? {} : { cookie: sent }) },
          redirect: 'manual',
        }),
        name,
        `${who}'s "${action} my team" at ${name}`,
      );
    };
    for (const who of people) {
      for (const { what, slug } of hidden) {
        const there = await post(who, slug);
        const none = await post(who, noSlugOf(slug));
        if (none.status !== 404) found.push(`${who}'s "${action}" at no league: ${none.status}`);
        compare(`${who}'s "${action} my team" at the ${what} league`, there, none, true);
      }
    }
  }
  return found;
}

/**
 * The admin Teams forms over HTTP (step 2.51), as a browser with no script posts them:
 * the owner adds a team, puts a player on its roster with a number and marks them as
 * having left; someone who may not open the Teams area changes nothing. The commands'
 * own rules are tested beside the code (apps/web/src/server/stand-in-admin-teams.test.ts).
 */
/**
 * The two stylesheets we serve ourselves are public and kept by browsers and shared
 * caches, so nothing of a person's session may ride on their answers: no cookie is ever
 * set, whatever cookies the request carries. A request with a renewing token and no
 * session is the one the proxy would act on (it clears an ended one, as checkSignIn
 * shows on a page), so the stylesheets must not pass through the proxy at all.
 */
async function checkStylesheets(origin) {
  const problems = [];
  const home = await (await fetch(`${origin}/north-valley`)).text();
  const linked = /href="(\/display\.css\?v=[0-9a-f]+)"/.exec(home)?.[1];
  if (linked === undefined)
    problems.push('a league page does not link to /display.css with its mark');
  const carried = [
    ['no cookies', ''],
    ['an ended renewing token', 'srl_renew=made-up-ended-token'],
    ['a session and a renewing token', `srl_session=${tokens.owner}; srl_renew=made-up-token`],
  ];
  for (const address of [linked ?? '/display.css', '/display.css', '/standalone.css']) {
    for (const [label, cookie] of carried) {
      const answer = await fetch(origin + address, {
        headers: cookie === '' ? {} : { cookie },
        redirect: 'manual',
      });
      const kept = answer.headers.get('cache-control') ?? '';
      if (answer.status !== 200 || !(answer.headers.get('content-type') ?? '').includes('css')) {
        problems.push(`${address} with ${label} answers ${answer.status}`);
      }
      if (answer.headers.getSetCookie().length > 0) {
        problems.push(`${address} with ${label} sets a cookie on an answer caches may keep`);
      }
      if (!kept.startsWith('public') || kept.includes('private') || kept.includes('no-store')) {
        problems.push(`${address} with ${label} is sent with cache-control "${kept}"`);
      }
    }
  }
  return problems;
}

/**
 * The page's own forms: those after the league's header. Since step 2.127 the header holds
 * the account button's "Sign out" form (twice: the phone menu and the laptop's button),
 * so forms are counted from the page's own content, as they were before it. The admin's
 * own frame (step 2.103) holds "Sign out" too, in its phone menu and again in its side
 * menu, which comes after its header: so the count starts where the page's content does
 * (`id="content"`, in the league's frame and in the admin's alike).
 */
function pageForms(html) {
  const content = html.indexOf('id="content"');
  return html.slice(Math.max(0, content >= 0 ? content : html.indexOf('</header>')));
}

/**
 * The framework's fields of the one League settings form that sets `key`, found by the
 * hidden field naming its setting, wherever the page draws it (step 2.125, T-352): Profile
 * and the Publish panel may come before the settings' forms. Since step 2.155 part 4 each
 * is a form with its own state: all its hidden `$ACTION…` boxes, as a browser sends them.
 * Undefined unless exactly one form sets it.
 */
function settingFormAction(html, key) {
  const forms = pageForms(html)
    .split('<form')
    .slice(1)
    .map((form) => form.slice(0, form.indexOf('</form>')))
    .filter((form) => form.includes('name="key"') && form.includes(`value="${key}"`));
  if (forms.length !== 1) return undefined;
  const found = [...forms[0].matchAll(/<input[^>]*>/g)]
    .map(([input]) => [
      /name="([^"]*)"/.exec(input)?.[1] ?? '',
      (/value="([^"]*)"/.exec(input)?.[1] ?? '').replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
    ])
    .filter(([name]) => name.startsWith('$ACTION'));
  return found.some(([name]) => name === '$ACTION_KEY' || name.startsWith('$ACTION_ID_'))
    ? found
    : undefined;
}

async function checkTeams(origin) {
  const problems = [];
  const as = (who) => ({ cookie: `srl_session=${tokens[who]}` });
  const pageOf = async (who, page) => (await fetch(origin + page, { headers: as(who) })).text();
  /**
   * Posts a form of `page` with the fields given: the `index`th form when `index` is a
   * number, or, when it is a field's name, the one form that has that field (so a form is
   * found by what it is, wherever the page puts it).
   */
  async function post(who, page, index, fields, formPage = page) {
    const html = await pageOf('owner', formPage);
    // A form's framework fields: a plain form's one `$ACTION_ID_…`, or all the hidden
    // `$ACTION…` boxes of a form with its own state (step 2.155: "Add team"), as sent.
    const actionFieldsOf = (form) => {
      const found = [...form.matchAll(/<input[^>]*>/g)]
        .map(([input]) => [
          /name="([^"]*)"/.exec(input)?.[1] ?? '',
          (/value="([^"]*)"/.exec(input)?.[1] ?? '')
            .replaceAll('&quot;', '"')
            .replaceAll('&amp;', '&'),
        ])
        .filter(([name]) => name.startsWith('$ACTION'));
      return found.some(([name]) => name.startsWith('$ACTION_ID_') || name === '$ACTION_KEY')
        ? found
        : undefined;
    };
    const forms = pageForms(html)
      .split('<form')
      .slice(1)
      .map((form) => form.slice(0, form.indexOf('</form>')))
      .filter((form) => actionFieldsOf(form) !== undefined);
    let action;
    if (typeof index === 'number') {
      action = forms[index] === undefined ? undefined : actionFieldsOf(forms[index]);
    } else {
      const having = forms.filter((form) => form.includes(`name="${index}"`));
      if (having.length > 1) problems.push(`${page}: ${having.length} forms have ${index}`);
      action = having.length === 1 ? actionFieldsOf(having[0]) : undefined;
    }
    if (action === undefined) {
      problems.push(`${page}: no form ${index}`);
      return undefined;
    }
    const body = new FormData();
    for (const [name, value] of action) body.set(name, value);
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    return fetch(origin + page, {
      method: 'POST',
      body,
      headers: { origin, ...as(who) },
      redirect: 'manual',
    });
  }
  const to = (response) => {
    const location = new URL(response.headers.get('location') ?? '/nowhere', origin);
    return location.pathname + location.search;
  };
  const list = '/harbor-city/admin/teams';
  const added = await post('owner', list, 'shortName', {
    league: 'harbor-city',
    name: 'Blue Jays',
    useOwnColors: 'on',
  });
  if (added === undefined) return problems;
  const team = /^\/harbor-city\/admin\/teams\/([0-9a-f-]{36})$/.exec(to(added))?.[1];
  if (added.status !== 303 || team === undefined) {
    problems.push(`adding a team answers ${added.status} to ${to(added)}`);
    return problems;
  }
  const page = `${list}/${team}`;
  // A team with no one on it yet has two ways to add a player: someone new (first, step
  // 2.194) and one of the league's people (the league has people, step 2.152). The new
  // player's form is the one with a first name.
  // Step 2.184 part 3: both add forms are in the team's "Add a player" part.
  const addPart = `${page}?part=add`;
  const player = await post('owner', addPart, 'firstName', {
    league: 'harbor-city',
    team,
    firstName: 'Casey',
    lastName: 'Walker',
    jerseyNumber: '7',
    role: 'captain',
  });
  // Step 2.155: added, the browser goes back to the team's page, and the answer says so
  // once; since 2.184 part 3 it stays in the "Add a player" part for the next one.
  if (player === undefined || player.status !== 303 || !to(player).startsWith(addPart)) {
    problems.push(`adding a player answers ${player?.status} to ${player && to(player)}`);
    return problems;
  }
  // The answer is said once, in the part the add came from: read it before the roster.
  const addedAnswer = await pageOf('owner', to(player));
  const withPlayer = await pageOf('owner', page);
  // Step 2.184: the line is one line, its number on it; "Edit" opens its own form.
  if (!withPlayer.includes('Casey Walker') || !withPlayer.includes('>#7<')) {
    problems.push('the roster does not show the player added with a number');
  }
  if (!addedAnswer.includes('Saved: Casey Walker was added to Blue Jays.')) {
    problems.push('the new line does not say the player was added');
  }
  const entry = /data-roster-entry="([^"]+)"/.exec(withPlayer)?.[1];
  const editPage = `${page}?edit=${entry}`;
  const opened = await pageOf('owner', editPage);
  const version = /name="version" value="([^"]+)"[^>]*\/><p><label>Number/.exec(opened)?.[1];
  const forms = [...pageForms(opened).matchAll(/name="(\$ACTION_ID_[^"]+)"/g)].length;
  // The one player's "mark as left" form is the one with a day they left.
  const gone = await post(
    'owner',
    page,
    'leftOn',
    {
      league: 'harbor-city',
      team,
      entry,
      version: version ?? '1',
      // Twelve days before the world's today: a day that has passed, whatever day this runs.
      leftOn: leagueDay(worldNow, -12),
    },
    editPage,
  );
  // The answer lands on the marked player's own line (step 2.161); since step 2.155 part 6
  // it is the server's one-time notice, so the address is the team's page and nothing more.
  if (gone === undefined || entry === undefined || gone.status !== 303 || to(gone) !== page) {
    problems.push(
      `marking a player as left answers ${gone?.status} to ${gone && to(gone)} of ${forms} forms`,
    );
    return problems;
  }
  // The day is written in words, as the public pages write a day (step 2.103).
  if (
    !(await pageOf('owner', page)).includes(
      `Casey Walker, left on ${leagueDayWords(worldNow, -12)}`,
    )
  ) {
    problems.push('the roster does not show the player who left');
  }
  // Forged posts change nothing: a league field that is not the page's league is "not
  // found", and another league's team id is not a team of this league (T-23).
  const forgedLeague = await post('owner', list, 0, { league: 'north-valley', name: 'Forged' });
  if (forgedLeague !== undefined && forgedLeague.status === 303) {
    problems.push(
      `a post naming another league was taken (${forgedLeague.status} to ${to(forgedLeague)})`,
    );
  }
  const lions = /\/north-valley\/admin\/teams\/([0-9a-f-]{36})/.exec(
    await pageOf('owner', '/north-valley/admin/teams'),
  )?.[1];
  if (lions === undefined) {
    problems.push('the north valley list does not link its teams');
  } else {
    // The details' form, the first of the details part (step 2.184).
    const hijack = await post(
      'owner',
      page,
      0,
      {
        league: 'harbor-city',
        team: lions,
        version: '1',
        name: 'Hijacked',
      },
      `${page}?part=details`,
    );
    // Step 2.155: refused in the answer to the post itself, the form drawn again.
    const hijackSaid = hijack === undefined ? '' : await hijack.text();
    if (
      hijack !== undefined &&
      (hijack.status === 303 || !hijackSaid.includes('That team is not there.'))
    ) {
      problems.push(`another league's team id was not refused (${hijack.status} to ${to(hijack)})`);
    }
  }
  for (const where of ['/north-valley/admin/teams', list]) {
    const html = await pageOf('owner', where);
    if (html.includes('Forged') || html.includes('Hijacked')) {
      problems.push(`a forged post changed ${where}`);
    }
  }
  if (!(await pageOf('owner', '/north-valley/admin/teams')).includes('Lions')) {
    problems.push('the north valley teams lost Lions');
  }
  // Someone who may not manage teams changes nothing, and the team page is refused.
  const refused = await post(
    'scheduler',
    '/north-valley/admin/teams',
    0,
    {
      league: 'north-valley',
      name: 'Sneaky',
    },
    '/north-valley/admin/teams',
  );
  if (refused !== undefined && refused.status === 303) {
    problems.push(`a scheduler's team was taken (${refused.status})`);
  }
  if (
    !(await pageOf('owner', '/north-valley/admin/teams')).includes('Lions') ||
    (await pageOf('owner', '/north-valley/admin/teams')).includes('Sneaky')
  ) {
    problems.push('the scheduler changed the north valley teams');
  }
  return problems;
}

/**
 * The admin League settings forms over HTTP (step 2.48), as a browser with no script
 * posts them: the owner saves a setting and goes back to its default; a value outside
 * the limits and a stale version are refused with their own words; someone who may not
 * open the settings area changes nothing. The commands' own rules are tested beside
 * the code (apps/web/src/features/settings-area/settings-area.test.ts).
 */
async function checkSettings(origin) {
  const problems = [];
  const as = (who) => ({ cookie: `srl_session=${tokens[who]}` });
  // Since step 2.267 (T-822) the setting's form is on its own page in its section, and a
  // save goes back to the section, where the setting's row says "Saved" once.
  const section = '/north-valley/admin/settings?section=scoring';
  const page = `${section}&setting=who-may-score`;
  const pageOf = async (who, at = page) => (await fetch(origin + at, { headers: as(who) })).text();
  const rowOf = (html) => {
    const start = html.indexOf('data-row="who-may-score"');
    if (start < 0) return '';
    const end = html.indexOf('data-row="', start + 1);
    return html.slice(start, end < 0 ? undefined : end);
  };
  async function post(who, fields) {
    const action = settingFormAction(await pageOf('owner'), fields.key);
    if (action === undefined) {
      problems.push(`settings: no one form sets ${fields.key}`);
      return undefined;
    }
    const body = new FormData();
    for (const [name, value] of action) body.set(name, value);
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    const response = await fetch(origin + page, {
      method: 'POST',
      body,
      headers: { origin, ...as(who) },
      redirect: 'manual',
    });
    const location = new URL(response.headers.get('location') ?? '/nowhere', origin);
    // Since step 2.155 part 4 a refusal is said in the answer to the post itself.
    const body200 = response.status === 200 ? await response.text() : '';
    return {
      status: response.status,
      to: location.pathname + location.search + location.hash,
      body: body200,
    };
  }
  const key = 'games.whoMayScore';
  // Saved: back to the setting's own place, nothing of it in the address; posted twice
  // with one token (a double tap), it is saved once and both posts are answered so.
  const once = { league: 'north-valley', key, version: '', value: 'assignedOnly' };
  const token = { requestToken: '0b7c4a52-1f3e-4d2a-9c11-5e6f7a8b9c0d' };
  const saved = await post('owner', { ...once, ...token });
  const again = await post('owner', { ...once, ...token });
  const place = `${section}#setting-games-whoMayScore`;
  if (saved?.to !== place || again?.to !== place) {
    problems.push(`saving a setting twice answers ${saved?.to} and ${again?.to}`);
    return problems;
  }
  const after = rowOf(await pageOf('owner', section));
  if (
    !after.includes('data-said="saved"') ||
    !after.includes('>Saved: Which games a scorekeeper may score.<')
  ) {
    problems.push("the setting's row does not say the setting was saved, by its name");
  }
  const form = await pageOf('owner');
  if (
    !form.includes('You have changed this.') ||
    !form.includes('Go back to how every league starts')
  ) {
    problems.push("the setting's page does not show the saved value");
  }
  if ((await pageOf('owner', section)).includes('data-said="saved"')) {
    problems.push('a reload of the settings page says the old "Saved" again');
  }
  const stale = await post('owner', {
    league: 'north-valley',
    key,
    version: '',
    value: 'anyScorekeeper',
  });
  if (
    stale?.status !== 200 ||
    !stale.body.includes('data-problem="setting"') ||
    !stale.body.includes('Someone else changed the league since you opened this page') ||
    !stale.body.includes('data-saved-now="value"')
  ) {
    problems.push(`a stale version was not refused in the page (${stale?.status} ${stale?.to})`);
  }
  const outside = await post('owner', {
    league: 'north-valley',
    key,
    version: '1',
    value: 'nobody',
  });
  if (
    outside?.status !== 200 ||
    !/<fieldset class="settings-choice" aria-invalid="true"[^>]*><legend>Which games a scorekeeper/.test(
      outside.body,
    ) ||
    !outside.body.includes(
      '>Which games a scorekeeper may score: That value is not allowed for this setting. Check what it accepts and try again.<',
    )
  ) {
    problems.push(`a value outside the limits was not refused in the page (${outside?.to})`);
  }
  // A choice that does not exist: the stored choice is still drawn chosen, one of the two.
  const outsideGroup =
    /<fieldset class="settings-choice" aria-invalid="true"[^>]*>[\s\S]*?<\/fieldset>/.exec(
      outside?.body ?? '',
    )?.[0];
  if ((outsideGroup?.match(/ checked=""/g) ?? []).length !== 1) {
    problems.push('a choice that does not exist, refused, leaves no stored choice drawn chosen');
  }
  const cleared = await post('owner', {
    league: 'north-valley',
    key,
    version: '1',
    intent: 'clear',
  });
  if (cleared?.to !== place) {
    problems.push(`going back to the default answers ${cleared?.to}`);
  }
  if ((await pageOf('owner')).includes('Go back to how every league starts')) {
    problems.push('the settings page still shows a value after going back to the default');
  }
  // A scheduler may not open the area, so the post is refused and nothing is saved.
  const refused = await post('scheduler', {
    league: 'north-valley',
    key,
    version: '',
    value: 'assignedOnly',
  });
  if (refused !== undefined && refused.status === 303) {
    problems.push(`a scheduler's setting was taken (${refused.to})`);
  }
  if ((await pageOf('owner')).includes('You have changed this.')) {
    problems.push('the scheduler changed a setting');
  }
  return problems;
}

/**
 * The site notice and "do not index" (step 2.60, U-10, U-18, record 107), on every public
 * page of a league: the home, schedule, standings, statistics and teams pages, team pages
 * and a game page. (a) A league whose owner typed a notice (with
 * markup in it, drawn as text) and asked not to be indexed shows the notice on each page,
 * as a named region, and marks each page's head with the league's own robots mark
 * (`noarchive` beside `noindex`: the test copy's own mark has `noindex` on every page, so
 * the league's is told apart by it). (b) The youth league, and the adult league with a
 * recorded child (north-valley), are marked on every page though they set nothing (U-18).
 * (c) An adult league with no recorded child (still-waters, the empty league) is marked
 * only while it asks, and north-valley's notice goes when it is cleared. The settings go
 * back to the defaults at the end, so the checks after see the world as before.
 */
async function checkSiteMarks(origin) {
  const problems = [];
  const as = { cookie: `srl_session=${tokens.owner}` };
  const leagueMark = /<meta name="robots" content="[^"]*noarchive[^"]*"/;
  const notice = 'Unofficial demo <b>not run by</b> anyone';
  const escaped = 'Unofficial demo &lt;b&gt;not run by&lt;/b&gt; anyone';
  async function pagesOf(league, more) {
    const fixed = ['', '/schedule', '/standings', '/stats', '/teams'].map((p) => `/${league}${p}`);
    return [...fixed, ...more];
  }
  async function walk(league, { marked, withNotice }) {
    for (const path of await pagesOf(league, more[league])) {
      const response = await fetch(origin + path);
      const html = await response.text();
      if (response.status !== 200) problems.push(`site marks: ${path} answers ${response.status}`);
      if (leagueMark.test(html) !== marked) {
        problems.push(`site marks: ${path} ${marked ? 'lacks' : 'has'} the league's robots mark`);
      }
      const shown = html.includes(`aria-label="Notice from the league"><p>${escaped}</p>`);
      if (shown !== withNotice) {
        problems.push(`site marks: ${path} ${withNotice ? 'lacks' : 'has'} the league's notice`);
      }
      if (html.includes('<b>not run by</b>'))
        problems.push(`site marks: ${path} drew the notice as markup`);
    }
  }
  // Each setting's form is on its own page in Privacy and public site (step 2.267, T-822).
  const rows = { 'site.notice': 'site-notice', 'site.doNotIndex': 'do-not-index' };
  async function save(key, fields, league = 'north-valley') {
    const section = `/${league}/admin/settings?section=privacy`;
    const page = `${section}&setting=${rows[key]}`;
    const html = await (await fetch(origin + page, { headers: as })).text();
    const action = settingFormAction(html, key);
    if (action === undefined) problems.push(`site marks: no one form sets ${key} in ${league}`);
    const body = new FormData();
    for (const [name, value] of action ?? []) body.set(name, value);
    for (const [name, value] of Object.entries({ league, key, ...fields })) {
      body.set(name, value);
    }
    const response = await fetch(origin + page, {
      method: 'POST',
      body,
      headers: { origin, ...as },
      redirect: 'manual',
    });
    const to = response.headers.get('location') ?? '';
    if (response.status !== 303 || to !== `${section}#setting-${key.replaceAll('.', '-')}`)
      problems.push(`site marks: saving ${key} in ${league} answers ${response.status} ${to}`);
  }
  const more = {
    'north-valley': ['/north-valley/teams/owls', `/north-valley/games/${game(2)}`],
    'harbor-city': ['/harbor-city/teams/comets', '/harbor-city/teams/rockets'],
    'still-waters': [],
  };
  await walk('north-valley', { marked: true, withNotice: false });
  await walk('harbor-city', { marked: true, withNotice: false });
  await walk('still-waters', { marked: false, withNotice: false });
  for (const [at, words] of [
    ['', 'Privacy and public site'],
    ['&setting=site-notice', 'A notice at the top of every public page'],
    ['&setting=do-not-index', 'Ask search engines not to show this league'],
  ]) {
    const page = `/north-valley/admin/settings?section=privacy${at}`;
    const settings = await (await fetch(origin + page, { headers: as })).text();
    if (!settings.includes(words)) problems.push(`site marks: ${page} lacks "${words}"`);
  }
  await save('site.notice', { version: '', value: notice });
  await save('site.doNotIndex', { version: '', value: 'true' });
  await walk('north-valley', { marked: true, withNotice: true });
  await save('site.notice', { version: '1', intent: 'clear' });
  await save('site.doNotIndex', { version: '1', intent: 'clear' });
  await walk('north-valley', { marked: true, withNotice: false });
  await save('site.doNotIndex', { version: '', value: 'true' }, 'still-waters');
  await walk('still-waters', { marked: true, withNotice: false });
  await save('site.doNotIndex', { version: '1', intent: 'clear' }, 'still-waters');
  await walk('still-waters', { marked: false, withNotice: false });
  return problems;
}

/**
 * The made-up world answers only this computer (step 2.152; review 1 M4, review 2 M1).
 * Another computer cannot connect at all: the server listens on the loopback address
 * only, so this computer's own network address is refused. A request addressed to another
 * host (a `.test` name included, unless it is PUBLIC_BASE_URL's), or carrying a sign of
 * having been passed on by another server (Forwarded, Via, an X-Forwarded-For from
 * elsewhere, an X-Forwarded-Host of another name), gets the plain page and nothing of any
 * league, with the made-up owner's cookie or without it, a page, an admin page or the API;
 * the same address on this computer's name is answered as usual. Sent with node:http,
 * since fetch keeps the Host header to itself.
 */
async function checkOtherHosts(port) {
  const problems = [];
  const ask = (host, address, cookie, more = {}) =>
    new Promise((resolve, reject) => {
      const request = http.request(
        {
          host: '127.0.0.1',
          port,
          path: address,
          headers: { host, ...(cookie === undefined ? {} : { cookie }), ...more },
        },
        (response) => {
          let body = '';
          response.setEncoding('utf8');
          response.on('data', (chunk) => (body += chunk));
          response.on('end', () => resolve({ status: response.statusCode, body }));
        },
      );
      request.on('error', reject);
      request.end();
    });
  const owner = `srl_session=${tokens.owner}`;
  const local = `localhost:${port}`;
  const refused = [
    ...['example.com', 'srleagues.example.com:443', 'localhost.evil.example', 'other.test'].map(
      (host) => [`Host ${host}`, host, {}],
    ),
    ['CF-Connecting-IP', local, { 'cf-connecting-ip': '10.0.0.5' }],
    ['Forwarded', local, { forwarded: 'for=10.0.0.5' }],
    ['Via', local, { via: '1.1 a-proxy' }],
    ['X-Forwarded-For from elsewhere', local, { 'x-forwarded-for': '10.0.0.5' }],
    ['X-Forwarded-For passed on', local, { 'x-forwarded-for': '127.0.0.1, 10.0.0.5' }],
    ['X-Forwarded-Host of another name', local, { 'x-forwarded-host': 'example.com' }],
  ];
  for (const [what, host, more] of refused) {
    for (const address of [
      '/north-valley',
      '/north-valley/admin/teams',
      `/api/v1/leagues/${northValley}/games/${liveGame}/snapshot`,
    ]) {
      for (const cookie of [undefined, owner]) {
        const { status, body } = await ask(host, address, cookie, more);
        const label = `${what} ${address}${cookie === undefined ? '' : ' (owner)'}`;
        if (status !== 421) problems.push(`${label}: status ${status}, not 421`);
        if (!body.includes('not requests passed on by another server')) {
          problems.push(`${label}: not the plain page`);
        }
        if (/North Valley|Falcons|Add a team/.test(body)) {
          problems.push(`${label}: shows the league`);
        }
      }
    }
  }
  const here = await ask(local, '/north-valley', owner);
  if (here.status !== 200 || !here.body.includes('North Valley League')) {
    problems.push(`this computer's own name is not answered (${here.status})`);
  }
  // What Next.js itself writes for a request from this computer is no sign of passing on.
  const asNextWrites = await ask(local, '/north-valley', owner, {
    'x-forwarded-for': '127.0.0.1',
    'x-forwarded-host': local,
  });
  if (asNextWrites.status !== 200) {
    problems.push(
      `a request with Next.js's own forwarding headers is refused (${asNextWrites.status})`,
    );
  }
  // This computer's own network addresses are not listened on: no other computer can connect.
  for (const address of networkAddresses()) {
    if (await connects(address, port)) {
      problems.push(`the made-up world can be reached at ${address}, not only at 127.0.0.1`);
    }
  }
  if (!here.body.includes('A made-up league on this computer.')) {
    problems.push('a made-up league page does not say it is made up');
  }
  return problems;
}

/** This computer's addresses on its networks (not loopback), as other computers reach it. */
function networkAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((entry) => entry !== undefined && !entry.internal)
    .map((entry) => entry.address);
}

/** Whether a connection to `address` on `port` is taken, within two seconds. */
function connects(address, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: address, port });
    const done = (answer) => {
      socket.destroy();
      resolve(answer);
    };
    socket.setTimeout(2000, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/**
 * The sign-in forms over HTTP (step 1.14), as a browser with no script posts them:
 * answers and cookies (T-68, T-69), refusal of a form posted from another site,
 * and the proxy clearing a session that has ended. The full flows, with codes, are
 * tested beside the code (apps/web/src/server/sign-in/flows.test.ts).
 */
async function checkSignIn(origin) {
  const problems = [];
  /**
   * Posts the `index`th form of `page`, as Next.js's no-script form post does: with every
   * hidden field the page drew in that form (the bot check's stand-in answer among them,
   * record 081), then `fields`; a field given as null is left out, as a bot posting the
   * form itself would leave it.
   */
  async function post(page, index, fields, from = origin) {
    const html = await (await fetch(origin + page)).text();
    const form = html.split('<form').slice(1)[index]?.split('</form>')[0];
    const id = form === undefined ? undefined : /name="(\$ACTION_ID_[^"]+)"/.exec(form)?.[1];
    if (id === undefined) {
      problems.push(`${page}: no form ${index}`);
      return undefined;
    }
    const body = new FormData();
    body.set(id, '');
    for (const [input] of form.matchAll(/<input\b[^>]*>/g)) {
      const attribute = (name) => new RegExp(`\\b${name}="([^"]*)"`).exec(input)?.[1];
      const name = attribute('name');
      if (attribute('type') === 'hidden' && name !== undefined && name !== id) {
        body.set(name, (attribute('value') ?? '').replaceAll('&amp;', '&'));
      }
    }
    for (const [name, value] of Object.entries(fields)) {
      if (value === null) body.delete(name);
      else body.set(name, value);
    }
    return fetch(origin + page, {
      method: 'POST',
      body,
      headers: { origin: from },
      redirect: 'manual',
    });
  }
  const cookieNamesOf = (response) =>
    response.headers
      .getSetCookie()
      .map((c) => c.split('=')[0])
      .sort();
  const where = (response) => {
    const location = new URL(response.headers.get('location') ?? '/nowhere', origin);
    return location.pathname + location.search;
  };

  // T-68: the same answer for the made-up member's address, which has an account
  // (stand-in-ports.ts, standInMember), and one that has none: asking to sign up,
  // the forgotten-password route, and a wrong password.
  const member = 'member@example.test';
  const nobody = 'nobody-here@example.test';
  const forms = [
    ['/signup', (email) => ({ email }), '/signup/code'],
    ['/signin/forgot', (email) => ({ email }), '/signup/code'],
    [
      '/signin',
      (email) => ({ email, password: 'not the password' }),
      '/signin?problem=wrongEmailOrPassword',
    ],
  ];
  for (const [page, fields, expected] of forms) {
    const answers = [];
    for (const email of [member, nobody]) {
      const response = await post(page, 0, fields(email));
      if (response === undefined) return problems;
      answers.push({
        status: response.status,
        to: where(response),
        cookies: cookieNamesOf(response),
      });
      problems.push(...policyProblems(`${page}'s form`, response, ''));
      for (const cookie of response.headers.getSetCookie()) {
        if (!/HttpOnly/i.test(cookie) || !/SameSite=lax/i.test(cookie)) {
          problems.push(
            `${page} sets a cookie without HttpOnly and SameSite=Lax: ${cookie.split('=')[0]}`,
          );
        }
      }
    }
    if (answers[0].status !== 303 || answers[0].to !== expected) {
      problems.push(`${page} answers ${answers[0].status} to ${answers[0].to}, not ${expected}`);
    }
    if (JSON.stringify(answers[0]) !== JSON.stringify(answers[1])) {
      problems.push(`${page} answers differently for an address with an account and one without`);
    }
  }
  // The bot check's stand-in refuses a form that comes without its answer, or with another,
  // at sign-in, sign-up and the forgotten password (T4 §6, record 081): the screen again
  // with its problem, and nothing set in the browser.
  const answerField = 'cf-turnstile-response';
  for (const [page, fields] of forms) {
    for (const answer of [null, 'a made-up wrong answer']) {
      const response = await post(page, 0, { ...fields(member), [answerField]: answer });
      if (response === undefined) return problems;
      const expected = `${page}?problem=botCheckFailed`;
      if (response.status !== 303 || where(response) !== expected) {
        problems.push(
          `${page} with ${answer === null ? 'no' : 'a wrong'} bot check answer: ${response.status} to ${where(response)}, not ${expected}`,
        );
      }
      if (response.headers.getSetCookie().length > 0) {
        problems.push(`${page} refused by the bot check still set ${cookieNamesOf(response)}`);
      }
    }
  }
  // The member's account is real: the right password signs in.
  const right = await post('/signin', 0, { email: member, password: 'made-up member password' });
  if (
    right !== undefined &&
    (where(right) !== '/account' || !cookieNamesOf(right).includes('srl_session'))
  ) {
    problems.push(`the made-up member could not sign in (${right.status} to ${where(right)})`);
  }
  // A form posted from another site changes nothing (T4 §5).
  const forged = await post(
    '/signup',
    0,
    { email: 'someone@example.test' },
    'https://evil.example',
  );
  if (
    forged !== undefined &&
    (forged.status === 303 || cookieNamesOf(forged).includes('srl_flow'))
  ) {
    problems.push(`a form posted from another site was taken (${forged.status})`);
  }
  // An ended session's renewing token is cleared by the proxy (T-69).
  const ended = await fetch(`${origin}/signin`, {
    headers: { cookie: 'srl_renew=made-up-ended-token' },
    redirect: 'manual',
  });
  const cleared = ended.headers.getSetCookie().find((c) => c.startsWith('srl_renew='));
  if (cleared === undefined || !/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(cleared)) {
    problems.push('an ended session was not cleared from the browser');
  }
  // Google's return address holds a one-time code: never passed on.
  const back = await fetch(`${origin}/signin/google?code=made-up`, { redirect: 'manual' });
  if (back.status !== 303 || where(back) !== '/signin?problem=googleFailed') {
    problems.push(
      `Google's return with no sign-in started answers ${back.status} to ${where(back)}`,
    );
  }
  if (back.headers.get('referrer-policy') !== 'no-referrer') {
    problems.push(`Google's return sends referrer-policy "${back.headers.get('referrer-policy')}"`);
  }
  return problems;
}
