// signed-in-leagues.ts (step 2.127, record 066): who the session is, and the leagues it
// belongs to, asked only for the session's own account, with U-9 applied before a name
// comes back; and the leagues-of-an-account port has this one caller.
import type { AccountLeagueRow, MyLeague } from '@srleagues/core';
import { startingDesign } from '@srleagues/site';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { RequestFacts } from './context.ts';
import {
  leaguesOfMenu,
  leaguesOfPerson,
  personOf,
  sportsReadsAtOnce,
  withSports,
  type Warn,
} from './signed-in-leagues.ts';

const noWarn: Warn = () => {
  throw new Error('nothing should have been warned about');
};

const signedIn = {
  accountId: '01900000-0000-7000-8000-0000000000A1',
  email: 'olive@example.test',
  emailConfirmed: true,
  sessionId: 's',
  hasPassword: true,
  passwordEnteredAt: null,
  lastSignInAt: new Date('2026-11-01T10:00:00Z'),
};
const facts = (session: RequestFacts['session']): RequestFacts => ({
  host: 'h',
  path: '/',
  session,
});

const row = (n: number, status: AccountLeagueRow['status'], held: Partial<AccountLeagueRow>) => ({
  leagueId: `01900000-0000-7000-8000-00000000000${n}`,
  slug: `league-${n}`,
  name: `league-${n}`,
  status,
  isOwner: false,
  roles: [],
  leagueWideRoles: [],
  onRoster: false,
  ...held,
});

describe('personOf', () => {
  it('reads the session: a visitor, a signed-in person, an account problem', () => {
    expect(personOf(facts(null))).toEqual({ kind: 'visitor' });
    expect(personOf(facts({ ok: true, value: signedIn }))).toEqual({
      kind: 'signed-in',
      accountId: signedIn.accountId.toLowerCase(),
      email: 'olive@example.test',
    });
    expect(
      personOf(
        facts({ ok: false, error: { code: 'account-problem', problem: 'address-refused' } }),
      ),
    ).toEqual({ kind: 'account-problem', problem: 'address-refused' });
  });

  it('draws a session that ended or ran out as a visitor, never as someone', () => {
    for (const code of ['session-ended', 'access-expired'] as const) {
      expect(personOf(facts({ ok: false, error: { code } }))).toEqual({ kind: 'visitor' });
    }
  });
});

describe('leaguesOfPerson', () => {
  it('asks nothing for a visitor or an account problem', async () => {
    const asked: string[] = [];
    const ports = { leaguesOfAccount: async (id: string) => (asked.push(id), []) };
    expect(await leaguesOfPerson({ kind: 'visitor' }, ports, () => undefined)).toEqual([]);
    expect(
      await leaguesOfPerson(
        { kind: 'account-problem', problem: 'address-refused' },
        ports,
        () => undefined,
      ),
    ).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("asks for the person's own account only, and drops what U-9 hides before naming", async () => {
    const asked: string[] = [];
    const ports = {
      leaguesOfAccount: async (id: string) => {
        asked.push(id);
        return [
          row(1, 'live', { onRoster: true }),
          row(2, 'draft', { onRoster: true }),
          row(3, 'archived', { roles: ['coach'] }),
        ];
      },
    };
    const sites = (id: string) =>
      id.endsWith('2')
        ? { name: 'Secret Draft League', design: startingDesign('clean-court') }
        : id.endsWith('1')
          ? { name: 'Zebra League', design: startingDesign('clean-court') }
          : undefined;
    const found = await leaguesOfPerson(
      { kind: 'signed-in', accountId: 'a1', email: 'a@example.test' },
      ports,
      sites,
    );
    expect(asked).toEqual(['a1']);
    expect(found.map((l) => l.name)).toEqual(['league-3', 'Zebra League']);
    expect(JSON.stringify(found)).not.toContain('Secret Draft League');
  });
});

describe('withSports (step 2.292): the isolation case of the read across leagues', () => {
  const me = { kind: 'signed-in', accountId: 'a1', email: 'a@example.test' } as const;
  // The reader knows three leagues; the person belongs to two of them, and a third league,
  // "Elsewhere League", where they hold no role, is in the same reader's answer for others.
  const everyRow = [
    row(1, 'live', { isOwner: true }),
    row(2, 'draft', { roles: ['admin'], leagueWideRoles: ['admin'] }),
    row(3, 'live', {}),
  ];
  const elsewhere = everyRow[2]?.leagueId ?? '';
  const sites = (id: string) =>
    id === elsewhere
      ? { name: 'Elsewhere League', design: startingDesign('clean-court') }
      : undefined;

  it('asks the sports of the listed leagues only, as the session’s account, never another', async () => {
    const asked: string[] = [];
    const listed = await leaguesOfPerson(me, { leaguesOfAccount: async () => everyRow }, sites);
    const found = await withSports(
      me,
      listed,
      {
        sportsOfLeague: async (leagueId, accountId) => (
          asked.push(`${leagueId} as ${accountId}`),
          leagueId.endsWith('2') ? ['soccer'] : ['basketball']
        ),
      },
      noWarn,
    );
    expect(found.map((l) => [l.slug, l.sports])).toEqual([
      ['league-1', ['basketball']],
      ['league-2', ['soccer']],
    ]);
    expect(asked.sort()).toEqual([
      `${everyRow[0]?.leagueId} as a1`,
      `${everyRow[1]?.leagueId} as a1`,
    ]);
    // The league with no role of the person's is not named, nor asked about.
    expect(JSON.stringify(found)).not.toContain('Elsewhere League');
    expect(asked.join()).not.toContain(elsewhere);
  });

  it('asks nothing for a visitor, even when handed leagues', async () => {
    const asked: string[] = [];
    const listed = await leaguesOfPerson(me, { leaguesOfAccount: async () => everyRow }, sites);
    const found = await withSports(
      { kind: 'visitor' },
      listed,
      {
        sportsOfLeague: async (leagueId) => (asked.push(leagueId), []),
      },
      noWarn,
    );
    expect(found).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe('withSports and the admin menu under strain (review of 2.292, M2 and M3)', () => {
  const me = { kind: 'signed-in', accountId: 'a1', email: 'a@example.test' } as const;
  const many: MyLeague[] = Array.from({ length: 11 }, (_, n) => ({
    leagueId: `01900000-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`,
    slug: `league-${n}`,
    name: `League ${n}`,
    status: 'live',
    memberships: ['owner'],
    adminAreas: ['teams'],
  }));

  it(`reads at most ${sportsReadsAtOnce} leagues at once, and that many do run together`, async () => {
    let open = 0;
    let most = 0;
    const found = await withSports(
      me,
      many,
      {
        sportsOfLeague: async () => {
          open += 1;
          most = Math.max(most, open);
          await new Promise((done) => setTimeout(done, 5));
          open -= 1;
          return ['basketball'];
        },
      },
      noWarn,
    );
    expect(found.map((l) => l.sports)).toEqual(many.map(() => ['basketball']));
    expect(most, 'did not race').toBe(sportsReadsAtOnce);
  });

  it('gives one failing league "sport unknown" (null) and a warning, the rest their sports', async () => {
    const warned: string[] = [];
    const found = await withSports(
      me,
      many,
      {
        sportsOfLeague: async (leagueId) => {
          if (leagueId === many[3]?.leagueId) throw new Error('connection refused');
          return ['soccer'];
        },
      },
      (message, fields) => warned.push(`${message}: ${fields.reason}`),
    );
    expect(found.map((l) => l.sports)).toEqual(many.map((_, n) => (n === 3 ? null : ['soccer'])));
    expect(found.map((l) => l.leagueId)).toEqual(many.map((l) => l.leagueId));
    expect(warned).toHaveLength(1);
    expect(warned[0]).toContain('connection refused');
  });

  it('draws the admin menu without the list when the list cannot be read', async () => {
    const warned: string[] = [];
    const found = await leaguesOfMenu(
      me,
      () =>
        leaguesOfPerson(
          me,
          { leaguesOfAccount: async () => Promise.reject(new Error('down')) },
          () => undefined,
        ),
      { sportsOfLeague: async () => ['basketball'] },
      (message, fields) => warned.push(`${message}: ${fields.reason}`),
    );
    expect(found).toEqual([]);
    expect(warned).toHaveLength(1);
    expect(warned[0]).toContain('down');
  });

  it('reads no sports for one league, and lists two or more with theirs', async () => {
    const asked: string[] = [];
    const ports = {
      sportsOfLeague: async (leagueId: string) => (asked.push(leagueId), ['basketball']),
    };
    expect(await leaguesOfMenu(me, async () => many.slice(0, 1), ports, noWarn)).toEqual([]);
    expect(asked).toEqual([]);
    const two = await leaguesOfMenu(me, async () => many.slice(0, 2), ports, noWarn);
    expect(two.map((l) => [l.slug, l.sports])).toEqual([
      ['league-0', ['basketball']],
      ['league-1', ['basketball']],
    ]);
  });
});

describe('the leagues-of-an-account port has one caller (record 066)', () => {
  it('is called only here, with the session’s account, and defined only by the ports', () => {
    const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(full);
      }
    };
    walk(src);
    const using = (word: string) =>
      files
        .filter((file) => readFileSync(file, 'utf8').includes(word))
        .map((file) => path.relative(src, file).replaceAll('\\', '/'))
        .sort();
    expect(using('leaguesOfAccount')).toEqual([
      'server/database-ports.ts',
      'server/ports.ts',
      'server/signed-in-leagues.ts',
      'server/stand-in-ports.ts',
    ]);
    expect(using('leaguesOfPerson')).toEqual(['server/signed-in-leagues.ts']);
    // The sports of a league are asked only for a league listed for the session (step 2.292).
    expect(using('sportsOfLeague')).toEqual([
      'server/database-ports.ts',
      'server/ports.ts',
      'server/signed-in-leagues.ts',
      'server/stand-in-ports.ts',
    ]);
  });
});
