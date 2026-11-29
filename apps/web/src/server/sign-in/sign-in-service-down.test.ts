// Step 2.212 (T-576), the done test: the website started in staging mode while the
// sign-in service cannot be reached. The made-up seed database is served on this computer
// (serveMadeUpDatabase), the sign-in service is Supabase's real adapter speaking HTTP to
// the fake Supabase Auth (serveFakeSupabaseAuth), and between them sits a doorway of this
// test's own that, while "down", drops every connection without an answer. The 30-second
// re-ask runs on the test's own clock. Made-up keys and people only (T-201).
//
// Down: the website starts and serves a public page; a sign-in is refused in plain words
// and nobody is signed in or identified. Up again: within a minute, with no restart,
// sign-up and sign-in work. And a service that answers "off" still stops the start.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as databasePackage from '@srleagues/database';
import {
  createLocalBotCheck,
  createSupabaseSignIn,
  serveFakeSupabaseAuth,
} from '@srleagues/providers';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config-schema.ts';
import { t } from '../messages.ts';
import type { WebPorts } from '../ports.ts';
import { startWebApp, type StartupDeps } from '../startup.ts';
import { knownDevicesUnder } from './known-device.ts';
import { cookieNames, type CookieJar, type CookieOptions } from './cookies.ts';
import { webHealth } from '../health.ts';
import { leaguePageOutcome, resolveLeagueRequest } from '../league-gate.ts';
import { requestContext } from '../context.ts';
import { resolveLeagueApi } from '../league-api.ts';
import { trackerRefusalStatus } from '@srleagues/contracts';
import { leagueApiUrl } from '@srleagues/core';
import { onPublicPage, personOf } from '../signed-in-leagues.ts';
import {
  botCheckFieldsDrawn,
  signInWithPassword,
  signOut,
  unlessSignInShut,
  type FlowDeps,
} from './flows.ts';
import { askAgainMilliseconds, type Schedule } from './sign-in-gate.ts';
import { screenUrl } from './problems.ts';

const secretKey = 'made-up-supabase-secret-key-for-the-down-test';
const here = '127.0.0.1';
const device = {
  deviceId: 'down-test-device-00000001',
  label: 'Made-up phone',
  networkAddress: here,
};

const open: { close: () => Promise<void> }[] = [];
afterEach(async () => {
  for (const thing of open.splice(0)) await thing.close();
});

/** In front of `target`: forwards every request, or, while `down`, drops it unanswered. */
async function doorway(target: string) {
  const state = { down: true, dropped: 0 };
  const server: Server = createServer((request, response) => {
    if (state.down) {
      state.dropped += 1;
      request.socket.destroy();
      return;
    }
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const headers: Record<string, string> = {};
      for (const [name, value] of Object.entries(request.headers)) {
        if (typeof value === 'string' && name !== 'host') headers[name] = value;
      }
      const body = Buffer.concat(chunks);
      void fetch(`${target}${request.url ?? '/'}`, {
        method: request.method ?? 'GET',
        headers,
        ...(body.length === 0 ? {} : { body }),
        redirect: 'manual',
      }).then(async (answer) => {
        response.writeHead(answer.status, Object.fromEntries(answer.headers.entries()));
        response.end(Buffer.from(await answer.arrayBuffer()));
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, here, resolve));
  const { port } = server.address() as AddressInfo;
  const closing = {
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
  open.push(closing);
  return { url: `http://localhost:${port}`, state };
}

/** The test's own clock for the re-ask: what is due runs when the test moves it on. */
function clock() {
  let at = 0;
  const due: { at: number; run: () => void }[] = [];
  const schedule: Schedule = (run, milliseconds) => {
    due.push({ at: at + milliseconds, run });
  };
  return {
    schedule,
    at: () => at,
    /** Moves on by `milliseconds`, running what falls due, and lets each run's question finish. */
    advance: async (milliseconds: number, settled: () => Promise<void>) => {
      at += milliseconds;
      for (;;) {
        const next = due.findIndex((d) => d.at <= at);
        if (next < 0) break;
        const [ready] = due.splice(next, 1);
        ready?.run();
        await settled();
      }
    },
  };
}

async function world(options: { mailerAutoconfirm?: boolean } = {}) {
  const served = await databasePackage.serveMadeUpDatabase({ underWay: true });
  open.push(served);
  const auth = await serveFakeSupabaseAuth({
    secretKey,
    ...(options.mailerAutoconfirm === undefined
      ? {}
      : { mailerAutoconfirm: options.mailerAutoconfirm }),
  });
  open.push(auth);
  const door = await doorway(auth.url);
  const config = loadConfig({
    APP_ENV: 'staging',
    PUBLIC_BASE_URL: 'http://localhost:3999',
    LOG_LEVEL: 'error',
    TRUSTED_PROXY: 'none',
    PLATFORM_DATABASE_URL: served.url,
    PLATFORM_DATABASE_SSL: 'off',
    SUPABASE_URL: door.url,
    SUPABASE_SECRET_KEY: secretKey,
    EMAIL_FROM: 'hello@example.test',
  });
  const c = clock();
  const alarms: [string, Readonly<Record<string, string>>][] = [];
  const warnings: [string, Readonly<Record<string, string>>][] = [];
  const deps: StartupDeps = {
    database: async () => databasePackage,
    realSignIn: (wiring) =>
      createSupabaseSignIn({ ...wiring, fetch: (url, init) => fetch(url, init) }),
    log: () => {},
    warn: (message, fields) => warnings.push([message, fields]),
    alarm: (message, fields) => alarms.push([message, fields]),
    signInSchedule: c.schedule,
  };
  return { auth, door, config, deps, clock: c, alarms, warnings };
}

/** A browser played by a cookie jar. */
function browser() {
  const cookies = new Map<string, { value: string; options: CookieOptions }>();
  const jar: CookieJar = {
    get: (name) => cookies.get(name)?.value,
    set: (name, value, options) => {
      if (options.maxAge <= 0) cookies.delete(name);
      else cookies.set(name, { value, options });
    },
    delete: (name) => {
      cookies.delete(name);
    },
  };
  return { cookies, visit: { jar, networkAddress: here, userAgent: 'Made-up browser' } };
}

function flowDepsOf(ports: WebPorts): FlowDeps {
  return {
    signIn: ports.signIn,
    mail: ports.signInMail,
    // The local check, which passes the answer the form would hold.
    botCheck: createLocalBotCheck({ appEnv: 'test' }),
    secureCookies: false,
    siteOrigin: 'http://localhost:3999',
    testCopy: ports.testCopy,
    now: () => new Date(),
    knownDevices: knownDevicesUnder('made-up secret for the down test'),
  };
}

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: false,
  sameSite: 'lax',
  path: '/',
  maxAge: 3600,
};

const refusedOnScreen = screenUrl('signin', { problem: 'signInUnavailable' });

describe('the website while the sign-in service cannot answer (step 2.212)', () => {
  it('starts and serves visitors; refuses sign-in in plain words; opens within a minute of the service answering "on", with no restart', async () => {
    const w = await world();
    const ports = await startWebApp(w.config, w.deps);
    // It asked, and was not answered.
    expect(w.door.state.dropped).toBeGreaterThanOrEqual(1);
    expect(w.alarms).toEqual([
      ['sign-in service not answering: signing in is shut', { kind: 'no-connection' }],
    ]);

    // A public page's data is served from the database.
    expect(await ports.findLeague('lakeside')).toMatchObject({ slug: 'lakeside' });

    // A sign-in is refused on its screen, in plain words; nothing reached the service.
    const email = `down-${Date.now().toString(36)}@example.test`;
    const password = 'a made-up chosen password';
    const b = browser();
    const deps = flowDepsOf(ports);
    const fields = { email, password, ...botCheckFieldsDrawn(deps.botCheck.widget) };
    const refused = await unlessSignInShut('signin', () =>
      signInWithPassword(fields, b.visit, deps),
    );
    expect(refused.to).toBe(refusedOnScreen);
    expect(t('problem.signInUnavailable')).toBe(
      'Signing in is not available right now. Please try again in a minute.',
    );
    expect(b.cookies.has(cookieNames.session)).toBe(false);
    // Nobody is signed in: a session cookie, whoever's, is answered "not available".
    const who = await ports.identify('made-up-access-token');
    expect(who.ok ? 'signed in' : who.error).toEqual({
      code: 'account-problem',
      problem: 'sign-in-unavailable',
    });
    expect(t('account.problem.signInUnavailable')).toMatch(
      /^Signing in is not available right now\./,
    );
    expect(w.auth.callsTo('POST', '/token')).toBe(0);

    // T-576 amended (H1): the same browser, session cookie and all, is a visitor on every
    // public page (the live game's included); only a page that needs a signed-in person
    // is sent to the account page, which says signing in is not available.
    const gateDeps = { ...ports, siteOrigin: 'http://localhost:3999' };
    const facts = { host: 'localhost:3999', path: '/lakeside', session: who };
    const built = await requestContext(facts, gateDeps);
    expect(built.ok && built.value.kind === 'league' ? built.value.account : 'refused').toBe(null);
    const resolved = await resolveLeagueRequest(facts, gateDeps);
    expect(leaguePageOutcome(resolved, { page: 'site' }).kind).toBe('show');
    expect(leaguePageOutcome(resolved, { page: 'score' })).toEqual({ kind: 'account-problem' });
    expect(leaguePageOutcome(resolved, { page: 'admin', area: null })).toEqual({
      kind: 'account-problem',
    });
    // Our front page too: a visitor's, nothing about signing in.
    expect(onPublicPage(personOf(facts))).toEqual({ kind: 'visitor' });
    expect(personOf(facts)).toEqual({ kind: 'account-problem', problem: 'sign-in-unavailable' });
    // "Sign out" clears our cookies even while shut; the service's side is skipped.
    const leaving = browser();
    leaving.visit.jar.set(cookieNames.session, 'made-up-access-token', cookieOptions);
    leaving.visit.jar.set(cookieNames.renew, 'made-up-renew-token', cookieOptions);
    const out = await unlessSignInShut('signin', () => signOut({}, leaving.visit, deps));
    expect(out.to).not.toMatch(/problem=/);
    expect(leaving.cookies.size).toBe(0);
    expect(w.auth.callsTo('POST', '/logout')).toBe(0);
    // T-577: the health check still says "ok" (the site serves visitors), and that
    // signing in is shut.
    const health = await webHealth({ started: async () => ports });
    expect(health.httpStatus).toBe(200);
    expect(health.body.checks).toEqual({ startup: 'ok', database: 'ok', signIn: 'shut' });

    // The close (Low): a scorer mid-game at a command endpoint is told signing in is not
    // available (the tracker holds the taps), never a visitor's refusal; a public read of
    // the same endpoint stays a visitor's.
    const league = built.ok && built.value.kind === 'league' ? built.value.league : undefined;
    if (league === undefined) throw new Error('the league was not found');
    const apiFacts = { ...facts, path: leagueApiUrl({ id: league.id }, ['games']) };
    expect(await resolveLeagueApi(apiFacts, ['games'], gateDeps)).toEqual({
      ok: false,
      refusal: { status: 503, error: 'sign-in-unavailable' },
    });
    expect(trackerRefusalStatus['sign-in-unavailable']).toBe(503);
    const read = await resolveLeagueApi(apiFacts, ['games'], gateDeps, 'visitor');
    expect(read.ok ? read.holder : 'refused').toBe(undefined);

    // The service comes back. The next ask is due within 30 seconds; within a minute it is open.
    w.door.state.down = false;
    // The answer comes over a real connection: waited for by real time (at most 5 s), not
    // by a count of turns, which a busy machine can use up first.
    const settled = async () => {
      const until = Date.now() + 5_000;
      while (Date.now() < until && !(await isOpen(ports))) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    };
    await w.clock.advance(askAgainMilliseconds, settled);
    expect(w.clock.at()).toBeLessThanOrEqual(60_000);
    expect(await isOpen(ports)).toBe(true);
    expect(w.warnings).toContainEqual([
      'sign-in service answered: signing in is open',
      { kind: 'on' },
    ]);

    // The same ports, no restart: sign up by the code, then sign in through the flow.
    expect((await ports.signIn.startSignUp({ email, networkAddress: here })).ok).toBe(true);
    const proved = await ports.signIn.verifyCode({
      email,
      code: w.auth.codeFor(email) ?? '',
      networkAddress: here,
    });
    if (!proved.ok) throw new Error(`the code was refused: ${proved.error.code}`);
    const made = await ports.signIn.setPassword({ proof: proved.value.proof, password, device });
    if (!made.ok) throw new Error(`the password was refused: ${made.error.code}`);
    const signedIn = await unlessSignInShut('signin', () =>
      signInWithPassword(fields, b.visit, deps),
    );
    expect(signedIn.to).not.toBe(refusedOnScreen);
    expect(signedIn.to).not.toMatch(/problem=/);
    expect(b.cookies.has(cookieNames.session)).toBe(true);
    expect((await webHealth({ started: async () => ports })).body.checks.signIn).toBe('open');
  }, 120_000);

  it('still refuses to start when the service answers "off"', async () => {
    const w = await world({ mailerAutoconfirm: true });
    w.door.state.down = false;
    await expect(startWebApp(w.config, w.deps)).rejects.toThrow(/does not confirm email addresses/);
    expect(w.alarms).toEqual([]);
  }, 120_000);
});

/** Whether a session is answered by the service rather than "not available". */
async function isOpen(ports: WebPorts): Promise<boolean> {
  const who = await ports.identify('made-up-access-token');
  return (
    who.ok || who.error.code !== 'account-problem' || who.error.problem !== 'sign-in-unavailable'
  );
}
