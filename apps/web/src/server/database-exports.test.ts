// League settings → Export on the database ports (step 2.132, O-9): asking for an export
// through the web's own check of the password again (T-70), the made-up database's build
// of it (made-up-export-build.ts) and the download's answer, on the seeded made-up
// database. Who may do what is written out here from the spec (P3 line 110: the owner and
// admins; T-86: only the account that asked collects it), not read from core.
import { fail, listMyExports, ok, readZipFile } from '@srleagues/core';
import * as database from '@srleagues/database';
import {
  createLocalBotCheck,
  type SessionIdentity,
  type SignInService,
} from '@srleagues/providers';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LeagueRequestContext, SignedInAccount } from './context.ts';
import { databasePorts } from './database-ports.ts';
import { exportDownloadAnswer, prepareExport, safeFileName } from './exports.ts';
import { madeUpExportBuild } from './made-up-export-build.ts';
import { identifyNamed, madeUpNameOf } from './named-identify.test-helper.ts';
import type { WebPorts } from './ports.ts';
import type { SignInMail } from './sign-in/sign-in-mail.ts';

let made: database.MadeUpDatabase;
let db: database.DatabaseHandle;
let ports: WebPorts;
let league: LeagueRequestContext['league'];
let now = new Date('2026-11-29T10:00:00Z');
const accounts = new Map<'owner' | 'admin' | 'scheduler', string>();
const sessions = new Map<string, SessionIdentity>();
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const back = '/lakeside/admin/settings/export';

async function accountFor(email: string): Promise<string> {
  const token = `token-${randomUUID()}`;
  sessions.set(token, {
    accountId: randomUUID(),
    email,
    emailConfirmed: true,
    sessionId: `session-${token}`,
    hasPassword: true,
    passwordEnteredAt: null,
    lastSignInAt: new Date('2026-11-01T10:00:00Z'),
  });
  const who = await identifyNamed(ports, token, madeUpNameOf(email));
  if (!who.ok) throw new Error(`${email} not signed in: ${who.error.code}`);
  return who.value.accountId;
}

/** The request of `who` whose password was typed `typed` minutes ago; null signed out. */
function requestOf(who: 'owner' | 'admin' | 'scheduler' | null, typed = 5): LeagueRequestContext {
  const accountId = who === null ? undefined : accounts.get(who);
  const account: SignedInAccount | null =
    accountId === undefined
      ? null
      : {
          accountId,
          sessionId: `session-${accountId}`,
          hasPassword: true,
          passwordEnteredAt: minutesAgo(typed),
          lastSignInAt: minutesAgo(typed),
        };
  return { kind: 'league', requestId: randomUUID(), account, league };
}
const download = (who: 'owner' | 'admin' | 'scheduler' | null, exportId: string) =>
  exportDownloadAnswer({ ok: true, context: requestOf(who), ports }, exportId);
const mine = async (who: 'owner' | 'admin') => {
  const context = requestOf(who);
  const listed = await listMyExports(
    { leagueId: league.id, accountId: context.account?.accountId ?? null, requestId: 'r' },
    {},
    ports.exports.deps,
  );
  if (!listed.ok) throw new Error(listed.error.code);
  return listed.value;
};

beforeAll(async () => {
  made = await database.madeUpDatabase({ underWay: true });
  db = database.createDatabase(made.source);
  const lakeside = made.leagues.find((l) => l.slug === 'lakeside');
  if (lakeside === undefined) throw new Error('no seed league');
  league = { id: lakeside.leagueId, slug: lakeside.slug, status: 'live' };
  ports = databasePorts({
    database,
    db,
    now: () => now,
    signIn: {
      identify: async ({ accessToken }: { accessToken: string }) => {
        const who = sessions.get(accessToken);
        return who === undefined ? fail({ code: 'session-ended' as const }) : ok(who);
      },
    } as unknown as SignInService,
    signInMail: {} as SignInMail,
    botCheck: createLocalBotCheck({ appEnv: 'test' }),
    log: () => {},
    warn: () => {},
    buildQueuedExports: madeUpExportBuild({
      transaction: database.commandTransaction(db, (scope) => ({
        jobs: database.jobsStore(scope),
        exports: database.exportsStore(scope),
      })),
      now: () => now,
      delayMs: 0,
      onError: (error) => {
        throw error;
      },
    }).build,
  });
  accounts.set('owner', lakeside.ownerAccountId);
  accounts.set('admin', await accountFor('admin@lakeside.example.test'));
  accounts.set('scheduler', await accountFor('scheduler@lakeside.example.test'));
}, 180_000);

afterAll(async () => {
  await db.close();
  await made.close();
});

describe('prepareExport', () => {
  it('sends someone whose password was typed over an hour ago to type it again first', async () => {
    const asked = await prepareExport(
      requestOf('owner', 61),
      randomUUID(),
      ports.exports,
      now,
      back,
    );
    expect(asked.kind).toBe('password-again');
    if (asked.kind !== 'password-again') return;
    expect(asked.to).toMatch(/^\/account\/confirm\?/);
    expect(new URL(asked.to, 'http://x').searchParams.get('next')).toBe(back);
    expect(await mine('owner')).toEqual([]);
  });

  it('asks for the export within the hour, and it is built and ready', async () => {
    const asked = await prepareExport(requestOf('owner'), randomUUID(), ports.exports, now, back);
    expect(asked.kind).toBe('asked');
    expect((await mine('owner')).map((e) => e.state)).toEqual(['ready']);
  });

  it('refuses someone signed out and a scheduler, and makes nothing', async () => {
    for (const who of [null, 'scheduler'] as const) {
      const asked = await prepareExport(requestOf(who), randomUUID(), ports.exports, now, back);
      expect(asked.kind).toBe('refused');
    }
  });
});

describe('the download', () => {
  it('gives the requester the zip as an attachment, kept by no cache', async () => {
    const asked = await prepareExport(requestOf('admin'), randomUUID(), ports.exports, now, back);
    if (asked.kind !== 'asked') throw new Error(asked.kind);
    const answer = await download('admin', asked.exportId);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('Content-Type')).toBe('application/zip');
    expect(answer.headers.get('Cache-Control')).toBe('no-store');
    expect(answer.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename="export-\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    const entries = readZipFile(new Uint8Array(await answer.arrayBuffer()));
    const teams = entries.find((e) => e.name === 'teams.csv');
    expect(new TextDecoder().decode(teams?.bytes).split('\n').length).toBeGreaterThan(2);
  });

  it('refuses another admin of the league (the owner), a scheduler and someone signed out', async () => {
    const asked = await prepareExport(requestOf('admin'), randomUUID(), ports.exports, now, back);
    if (asked.kind !== 'asked') throw new Error(asked.kind);
    expect((await download('owner', asked.exportId)).status).toBe(404);
    expect((await download('scheduler', asked.exportId)).status).toBe(404);
    const signedOut = await download(null, asked.exportId);
    expect(signedOut.status).toBe(401);
    expect(signedOut.headers.get('Cache-Control')).toBe('no-store');
    const gate = await exportDownloadAnswer(
      { ok: false, refusal: { status: 401, error: 'signed-out' } },
      asked.exportId,
    );
    expect(gate.status).toBe(401);
    expect((await download('admin', 'not-an-id')).status).toBe(404);
  });

  it('refuses the requester once the 24 hours are over', async () => {
    const asked = await prepareExport(requestOf('admin'), randomUUID(), ports.exports, now, back);
    if (asked.kind !== 'asked') throw new Error(asked.kind);
    const was = now;
    now = new Date(was.getTime() + 24 * 3600_000);
    try {
      expect((await download('admin', asked.exportId)).status).toBe(410);
      expect((await mine('admin')).find((e) => e.id === asked.exportId)?.state).toBe('expired');
    } finally {
      now = was;
    }
  });
});

describe('safeFileName', () => {
  it('keeps a plain zip name and replaces anything else', () => {
    expect(safeFileName('export-2026-11-29.zip')).toBe('export-2026-11-29.zip');
    expect(safeFileName('a"b\r\n.zip')).toBe('a-b-.zip');
    expect(safeFileName('../../x.csv')).toBe('export.zip');
  });
});
