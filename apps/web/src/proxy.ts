// Runs before every page. It writes the address exactly as it arrived (still
// percent-encoded, capitals kept) into a request header for the pages, overwriting
// any header of that name the browser sent, because the pages are given only the
// decoded parts and context.ts must see the address as it came (T-34, U-7).
//
// First of all, on made-up data (local work and tests: the made-up world, and the made-up
// database, whose ports carry the local tools of step 2.96), a request gets a plain page
// and nothing else unless it is addressed to this computer's own names (or the app's own
// `.test` name) and carries no sign of having been passed on by another server (step
// 2.152; this-computer.ts, answersOnlyHere). The made-up people's cookies are in the code.
// What keeps other computers out is that the made-up world listens on the loopback address
// only (scripts/web-listen.mjs); this check keeps out what can still arrive here.
//
// Outside production every answer it passes on, and its own plain page, carries
// `X-Robots-Tag: noindex` (do-not-index.ts, record 082): pages, API answers and error pages
// alike, since the header is set here, whatever the route then answers.
//
// A page of our site asked under a host that is not ours (the server fetching a form's new
// page from itself, at its own listening address) gets a plain answer and nothing else, so
// the browser goes there itself (other-host-render.ts, step 2.239).
//
// It also keeps a session going (T-69, T-70): when the browser sends the renewing
// token and no session cookie (it ran out), the session is renewed here, the page
// sees the new token, and the browser is given the new cookies (renew-session.ts).
import { NextResponse, type NextRequest } from 'next/server';
import { getConfig, isDevelopmentServer } from './server/config.ts';
import { webPorts } from './server/container.ts';
import { doNotIndex, doNotIndexHeader } from './server/do-not-index.ts';
import { t } from './server/messages.ts';
import { formTooLargePage, isNoScriptFormTooLarge } from './server/form-too-large.ts';
import { isLogoAddress, logoContentSecurityPolicy } from './server/logos.ts';
import { isPageAskedUnderOtherHost } from './server/other-host-render.ts';
import { publicGameShown } from './server/public-game-shown.ts';
import { publicPlayerShown, publicTeamInSeason } from './server/public-page-shown.ts';
import { accountProblemAt, refusalOf, type Refusal } from './server/refusal-status.ts';
import { pathHeader, refusalHeader } from './server/request-facts-header.ts';
import { sessionCookieName } from './server/session-cookie.ts';
import {
  contentSecurityPolicy,
  fixedContentSecurityPolicy,
  newNonce,
} from './server/security-headers.ts';
import { cookieNames, type CookieJar, type CookieOptions } from './server/sign-in/cookies.ts';
import { secureCookies } from './server/sign-in/next-visit.ts';
import { renewIfDue } from './server/sign-in/renew-session.ts';
import { forwardedAddress } from './server/site-name-case.ts';

type Change =
  | { readonly name: string; readonly value: string; readonly options: CookieOptions }
  | { readonly name: string; readonly value: null };

/**
 * The plain page a request gets when the app does not answer it: the made-up world
 * answers only requests made on this computer, to its own names (step 2.152). No session
 * is read first.
 */
function notAnswered(): NextResponse {
  const escape = (text: string) =>
    text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const title = escape(t('standIn.otherHost.title'));
  const body = escape(t('standIn.otherHost.body'));
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><main><h1>${title}</h1><p>${body}</p></main></body></html>`,
    {
      status: 421,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        // No script on this page, so none may run (record 081).
        'content-security-policy': fixedContentSecurityPolicy,
      },
    },
  );
}

/** The plain page for a form too large to read (form-too-large.ts), with no script in it. */
function formTooLarge(backTo: string): NextResponse {
  const words = {
    title: t('error.formTooLarge.title'),
    body: t('error.formTooLarge.body'),
    back: t('error.formTooLarge.back'),
  };
  return new NextResponse(formTooLargePage(words, backTo), {
    status: 413,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': fixedContentSecurityPolicy,
    },
  });
}

/** The app's ports, or undefined while it cannot start: the pages and /health say so. */
async function portsIfStarted() {
  try {
    return await webPorts();
  } catch {
    return undefined;
  }
}

/** The answer, marked "do not index" outside production (record 082). */
function marked(response: NextResponse): NextResponse {
  if (doNotIndex()) response.headers.set(doNotIndexHeader.name, doNotIndexHeader.value);
  return response;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  return marked(await answer(request));
}

/** The site's address, or undefined while the settings cannot be read: the pages say so. */
function siteOriginIfReadable(): string | undefined {
  try {
    return getConfig().PUBLIC_BASE_URL;
  } catch {
    return undefined;
  }
}

/**
 * The plain answer, with no page in it, to a page of our site asked under a host that is
 * not ours: after a form's redirect() it is the server fetching the new page from itself,
 * and Next.js then sends the browser there on its own, under our host
 * (other-host-render.ts, step 2.239). Nothing is read and nothing is drawn.
 */
function noPageDataHere(): NextResponse {
  return new NextResponse(null, {
    status: 404,
    headers: {
      'cache-control': 'no-store',
      'content-security-policy': fixedContentSecurityPolicy,
    },
  });
}

async function answer(request: NextRequest): Promise<NextResponse> {
  const ports = await portsIfStarted();
  if (ports?.answers(request.headers) === false) return notAnswered();
  const siteOrigin = siteOriginIfReadable();
  if (siteOrigin !== undefined && isPageAskedUnderOtherHost(request.headers, siteOrigin)) {
    return noPageDataHere();
  }
  const url = new URL(request.url);
  // A form sent without scripts larger than a server action reads (step 2.274): a plain
  // answer here, never Next.js's own error page; nothing of it is read.
  if (isNoScriptFormTooLarge(request.method, request.headers)) {
    return formTooLarge(`${url.pathname}${url.search}`);
  }
  // A league's page asked with capitals in the site's own words (`/North-Valley/Schedule`)
  // goes to the same address with them written small (step 2.172, site-name-case.ts).
  // On the site's own address, never the request's Host (fix 1).
  const forwarded = forwardedAddress(request.method, url, siteOrigin);
  if (forwarded !== null) return NextResponse.redirect(forwarded, 308);
  const changes: Change[] = [];
  if (
    request.cookies.has(cookieNames.renew) &&
    (request.cookies.get(cookieNames.session)?.value ?? '') === ''
  ) {
    const jar: CookieJar = {
      get: (name) => request.cookies.get(name)?.value,
      set: (name, value, options) => {
        request.cookies.set(name, value);
        changes.push({ name, value, options });
      },
      delete: (name) => {
        request.cookies.delete(name);
        changes.push({ name, value: null });
      },
    };
    // As before: a renewal needs the app, and its start-up failing is the page's to say.
    const started = ports ?? (await webPorts());
    await renewIfDue(jar, started.renewSession, secureCookies(), () => new Date());
  }

  const headers = new Headers(request.headers);
  headers.set(pathHeader, url.pathname + url.search);
  // This answer's script policy, with a nonce made for it alone (T-79, record 081). The nonce
  // Next.js stamps on its scripts (and the bot check's widget, nonceOf) is always the ANSWER's
  // policy: Next 16 copies every header the proxy puts on its answer into the request as well,
  // after the request's own (resolve-routes.js: `resHeaders[key] = value; req.headers[key] =
  // value;`). Writing the policy into the request too, over any the browser sent, is therefore
  // not what makes it work; it is harmless and kept as a guard should the framework change.
  // A logo's address (step 2.274, T-838) gets the logo's own policy, which allows nothing:
  // Next.js keeps this header over the one its route sets, so it is chosen here.
  const widget = ports?.botCheck.widget;
  const policy = isLogoAddress(url.pathname)
    ? logoContentSecurityPolicy
    : contentSecurityPolicy({
        nonce: newNonce(),
        botCheckOrigin: widget?.kind === 'turnstile' ? widget.origin : undefined,
        formTargets: ports?.formTargets,
        liveServiceUrl: ports?.liveListening?.url,
        development: isDevelopmentServer(),
      });
  headers.set('content-security-policy', policy);
  if (changes.length > 0) {
    const cookie = request.cookies.toString();
    if (cookie === '') headers.delete('cookie');
    else headers.set('cookie', cookie);
  }
  // Step 2.217 (record 108, T-980): a league page the gate refuses answers with its status
  // here, and the layouts draw its screen in place of the page (refusal-status.ts). Only a whole page asked for (GET or HEAD, not the
  // app's own data request, RSC).
  // The layouts are told the status was set (refusalHeader), so they draw the screen as an
  // ordinary page only when it was (fix round 1); the browser's own header is never kept.
  // A kept public page asked with a session that is none of our accounts' (a new sign-up who
  // has not given a name) goes to the account page first (accountProblemAt): the page itself
  // no longer reads the session (step 2.176 part 3). Never kept: it is this person's.
  const sendTo = await accountProblemHere(request, url, siteOrigin, ports);
  const refusal = sendTo === null ? await refusalHere(request, url, siteOrigin, ports) : null;
  if (refusal === null) headers.delete(refusalHeader);
  else headers.set(refusalHeader, String(refusal));
  const response =
    sendTo === null
      ? NextResponse.next({
          request: { headers },
          ...(refusal === null ? {} : { status: refusal }),
        })
      : NextResponse.redirect(new URL(sendTo, siteOrigin), 307);
  response.headers.set('Content-Security-Policy', policy);
  // An answer that sets cookies is never kept by a shared cache (the snapshot endpoint
  // also answers private to any request carrying a sign-in cookie).
  if (changes.length > 0 || sendTo !== null) {
    response.headers.set('Cache-Control', 'private, no-store');
  }
  for (const change of changes) {
    if (change.value === null) response.cookies.delete(change.name);
    else response.cookies.set(change.name, change.value, change.options);
  }
  return response;
}

/**
 * The account page holding this address, for a kept public page asked for (a whole page, GET
 * or HEAD, not the app's own data request) with a session that is none of our accounts'; null
 * otherwise, and when the sign-in service cannot be asked just now (the page answers as a
 * visitor's, as for any session it cannot read). One identification, only with a session.
 */
async function accountProblemHere(
  request: NextRequest,
  url: URL,
  siteOrigin: string | undefined,
  ports: Awaited<ReturnType<typeof portsIfStarted>>,
): Promise<string | null> {
  if (ports === undefined || siteOrigin === undefined) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (request.headers.has('rsc') || url.searchParams.has('_rsc')) return null;
  const token = request.cookies.get(sessionCookieName)?.value ?? '';
  try {
    return await accountProblemAt(
      url.pathname + url.search,
      token === '' ? null : () => ports.identify(token),
    );
  } catch {
    return null;
  }
}

/**
 * The gate's refusal for a whole league page asked for, or null. A second identification of
 * the session for an admin or tracker page, or a public page refused to a visitor (the page
 * identifies it again, record 108); none for a public page of a shown league. A game's page
 * of a shown league reads its game once more (part 2, T-988); a team's or a player's page
 * one small read, a page that reads a season the public's seasons (part 3, T-992). A gate that
 * cannot be asked just now says nothing: the page answers as it did before step 2.217.
 */
async function refusalHere(
  request: NextRequest,
  url: URL,
  siteOrigin: string | undefined,
  ports: Awaited<ReturnType<typeof portsIfStarted>>,
): Promise<Refusal | null> {
  if (ports === undefined || siteOrigin === undefined) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (request.headers.has('rsc') || url.searchParams.has('_rsc')) return null;
  try {
    const token = request.cookies.get(sessionCookieName)?.value ?? '';
    return await refusalOf(
      { host: request.headers.get('host') ?? '', path: url.pathname + url.search },
      token === '' ? null : () => ports.identify(token),
      { ...ports, siteOrigin },
      {
        gameShown: (leagueId, game) => publicGameShown(ports, leagueId, game),
        seasons: (leagueId) => ports.publicStats.seasonsOf(leagueId),
        teamInSeason: (leagueId, season, team) => publicTeamInSeason(ports, leagueId, season, team),
        playerShown: (leagueId, player) => publicPlayerShown(ports, leagueId, player),
      },
    );
  } catch {
    return null;
  }
}

// Every address but Next.js's own files, the icon and the two stylesheets we serve
// ourselves, matched exactly: a looser pattern (`favicon.ico` unanchored) also skipped
// addresses such as `/faviconXico`, whose pages would then see whatever header the
// browser sent. The pages check too (league-gate.ts, addressMatchesRoute).
// The stylesheets (`/display.css`, `/standalone.css`) are public and kept by browsers and
// shared caches: nothing of a person's session may ever ride on their answers, so a
// request for one never comes through here, where a session is renewed and its cookies set.
export const config = {
  matcher: ['/((?!_next/static/|_next/image|favicon\\.ico$|display\\.css$|standalone\\.css$).*)'],
};
