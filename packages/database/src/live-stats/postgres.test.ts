// Step 2.213 (audit "going online", M13): the tracker's own database connection, the one
// `npm run stats:copy`, `npm run stats:db-check` and the tracker's server mode open with
// DATABASE_URL. The address can neither switch encryption or the server's check off nor
// crash the process; with DATABASE_CA the server is always checked; without it, a
// database not on this computer is reached as before, with one plain line saying so.
// Made-up addresses and an embedded made-up database only (T-201).
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { connectionSettings, connectPostgres } from './postgres.ts';

const madeUpCa = '-----BEGIN CERTIFICATE-----\nmade-up\n-----END CERTIFICATE-----\n';
const remote = 'postgres://tracker:made-up-password@db.made-up.invalid:5432/postgres';

/** The audit's four ways an address can reach the connection's encryption. */
const auditQueries = ['', '?ssl=0', '?ssl=no-verify', '?ssl=false'];
/** And the other keys pg reads to turn encryption on or off, in mixed capitals. */
const moreQueries = [
  '?sslnegotiation=direct',
  '?SSLNegotiation=direct',
  '?ssl=true',
  '?sslmode=disable',
  '?sslmode=no-verify',
  '?sslrootcert=/made-up/ca.pem&sslcert=/made-up/c.pem&sslkey=/made-up/k.pem',
  '?uselibpqcompat=true&sslmode=require',
];
const sslKeys = [
  'ssl',
  'sslmode',
  'sslcert',
  'sslkey',
  'sslrootcert',
  'sslnegotiation',
  'uselibpqcompat',
];
const keysLeft = (connectionString: string) =>
  [...new URL(connectionString).searchParams.keys()].filter((k) =>
    sslKeys.includes(k.toLowerCase()),
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe('connectionSettings: what the address may not decide', () => {
  it('takes every encryption key out of the address, in any capitals, and keeps the rest', () => {
    for (const query of [...auditQueries, ...moreQueries]) {
      const { connectionString } = connectionSettings(`${remote}${query}`, {});
      expect(keysLeft(connectionString), query).toEqual([]);
    }
    const kept = connectionSettings(`${remote}?ssl=false&application_name=made-up&sslmode=off`, {});
    expect(new URL(kept.connectionString).searchParams.get('application_name')).toBe('made-up');
  });

  it('with DATABASE_CA, always checks the server against it, whatever the address says', () => {
    for (const query of [...auditQueries, ...moreQueries]) {
      for (const ssl of ['require', 'off', undefined] as const) {
        const settings = connectionSettings(
          `${remote}${query}`,
          ssl === undefined ? { ca: madeUpCa } : { ssl, ca: madeUpCa },
        );
        expect(settings.ssl, `${query} ${ssl}`).toEqual({ ca: madeUpCa, rejectUnauthorized: true });
        expect(settings.warning, query).toBeNull();
      }
    }
  });

  it('without it, encrypts as before and says in one line that the server is not checked', () => {
    for (const query of [...auditQueries, ...moreQueries]) {
      const settings = connectionSettings(`${remote}${query}`, { ssl: 'require' });
      expect(settings.ssl, query).toEqual({ rejectUnauthorized: false });
      expect(settings.warning, query).toMatch(/not being checked/);
      expect(settings.warning).toMatch(/DATABASE_CA/);
      expect(settings.warning).toContain('db.made-up.invalid');
      expect(settings.warning).not.toContain('made-up-password');
      expect(settings.warning).not.toMatch(/\n/);
    }
  });

  it('says nothing for a database on this computer, SSL on or off', () => {
    for (const address of [
      'postgres://u:p@localhost:5432/postgres?ssl=false',
      'postgres://u:p@LOCALHOST/postgres',
      'postgres://u:p@127.0.0.1:5432/postgres',
      'postgres://u:p@[::1]:5432/postgres',
      'postgres://u:p@localhost/postgres?host=/var/run/postgresql',
      'postgres://u:p@%2Fvar%2Frun%2Fpostgresql/postgres',
    ]) {
      const settings = connectionSettings(address, { ssl: 'require' });
      expect(settings.ssl, address).toEqual({ rejectUnauthorized: false });
      expect(settings.warning, address).toBeNull();
      expect(connectionSettings(address, { ssl: 'off' }), address).toMatchObject({
        ssl: false,
        warning: null,
      });
    }
  });

  it('with SSL off, still connects to a database not on this computer but says it is not encrypted', () => {
    for (const query of [...auditQueries, ...moreQueries]) {
      const settings = connectionSettings(`${remote}${query}`, { ssl: 'off' });
      expect(settings.ssl, query).toBe(false);
      expect(settings.warning, query).toMatch(/NOT ENCRYPTED/);
      expect(settings.warning).toMatch(/DATABASE_SSL=off/);
      expect(settings.warning).toContain('db.made-up.invalid');
      expect(settings.warning).not.toContain('made-up-password');
      expect(settings.warning).not.toMatch(/\n/);
    }
  });

  it('takes an empty host in the query string as none: the address host decides', () => {
    const settings = connectionSettings(`${remote}?host=`, { ssl: 'require' });
    expect(settings.warning).toContain('The database at db.made-up.invalid is');
    expect(
      connectionSettings('postgres://u:p@localhost/postgres?host=', { ssl: 'require' }).warning,
    ).toBeNull();
  });

  it('answers a bad percent sign in the host with the plain advice, not a URIError', () => {
    for (const ssl of ['require', 'off'] as const) {
      expect(() => connectionSettings('postgres://u:pw@a%zz/postgres', { ssl })).toThrow(
        /^DATABASE_URL looks cut short or has an unencoded symbol in it\. Copy the connection string/,
      );
    }
  });

  it('takes query_timeout out of the address, so the "fail, do not hang" guard stays', () => {
    for (const query of ['?query_timeout=0', '?QUERY_TIMEOUT=0&application_name=made-up']) {
      const { connectionString } = connectionSettings(`${remote}${query}`, {});
      const keys = [...new URL(connectionString).searchParams.keys()].map((k) => k.toLowerCase());
      expect(keys, query).not.toContain('query_timeout');
    }
  });

  it('judges by the host the address really reaches: a host in the query string wins', () => {
    const settings = connectionSettings(
      'postgres://u:p@localhost/postgres?host=db.made-up.invalid',
      { ssl: 'require' },
    );
    expect(settings.warning).toContain('db.made-up.invalid');
  });

  it('with a repeated host, judges by the last one, the one pg dials', () => {
    const fooled = connectionSettings(
      'postgres://u:p@localhost:5432/postgres?host=localhost&host=db.made-up.invalid',
      { ssl: 'require' },
    );
    expect(fooled.warning).toContain('at db.made-up.invalid is');
    const local = connectionSettings(
      'postgres://u:p@db.made-up.invalid/postgres?host=db.made-up.invalid&host=127.0.0.1',
      { ssl: 'require' },
    );
    expect(local.warning).toBeNull();
  });
});

describe('connectPostgres', () => {
  it('prints the line once, for a database not on this computer, and only then', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // pg's pool opens no connection until the first query: nothing is reached here.
    await (await connectPostgres(`${remote}?ssl=no-verify`, { ssl: 'require' })).close();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/DATABASE_CA/);
    warn.mockClear();
    // The review's address: a second `host` used to silence the line while pg went there.
    await (
      await connectPostgres(
        'postgres://u:pw@localhost:5432/postgres?host=localhost&host=db.made-up.invalid',
        { ssl: 'require' },
      )
    ).close();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('db.made-up.invalid');
    warn.mockClear();
    await (await connectPostgres(remote, { ssl: 'require', ca: madeUpCa })).close();
    await (await connectPostgres('postgres://u:p@localhost/postgres', {})).close();
    await (await connectPostgres('postgres://u:p@localhost/postgres', { ssl: 'off' })).close();
    expect(warn).not.toHaveBeenCalled();
    await (await connectPostgres(remote, { ssl: 'off' })).close();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/NOT ENCRYPTED/);
  });

  describe('on a made-up database over the network, without SSL', () => {
    let db: PGlite;
    let server: PGLiteSocketServer;
    beforeAll(async () => {
      db = new PGlite();
      // Room for more than one connection: a pool just closed may still hold its own for
      // a moment, and the server ends a connection beyond its limit.
      server = new PGLiteSocketServer({ db, port: 0, host: '127.0.0.1', maxConnections: 4 });
      await server.start();
    });
    afterAll(async () => {
      await server.stop();
      await db.close();
    });

    // The embedded server speaks no SSL: an address that could still switch SSL on would
    // fail here, and `?ssl=false` used to end the process inside pg.
    it('connects with every one of the addresses, and none crashes', async () => {
      for (const query of [...auditQueries, ...moreQueries]) {
        const pool = await connectPostgres(
          `postgres://postgres:postgres@${server.getServerConn()}/postgres${query}`,
          { ssl: 'off', max: 1, timeoutMs: 180_000 },
        );
        try {
          const { rows } = await pool.query<{ one: number }>('SELECT 1 AS one');
          expect(rows, query).toEqual([{ one: 1 }]);
        } finally {
          await pool.close();
        }
      }
    }, 300_000);
  });
});
