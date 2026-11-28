// Step 2.213's done test on a real PostgreSQL (audit "going online", M13): the tracker's
// own connection (`connectPostgres`, used by `npm run stats:copy`, `npm run stats:db-check`
// and the tracker's server mode with DATABASE_URL) against the throw-away server, which
// requires encryption with a certificate signed by a made-up authority. The audit's four
// addresses, and two more that pg reads, each connect encrypted and none ends the
// process; with the authority each is checked: the server's own authority is accepted,
// one that is not the server's is refused. Made-up data only (T-201).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectPostgres } from '../../packages/database/src/live-stats/postgres.ts';
import { ca, server } from './server.ts';

const notOurs = readFileSync(
  new URL(
    '../../packages/providers/src/platform-database/fixtures/made-up-database-ca.certificate.txt',
    import.meta.url,
  ),
  'utf8',
);
const queries = [
  '',
  '?ssl=0',
  '?ssl=no-verify',
  '?ssl=false',
  '?sslnegotiation=direct',
  '?sslmode=disable',
];

/** Whether this very connection is encrypted, as the server sees it. */
async function encrypted(url: string, given: string | undefined): Promise<boolean> {
  const db = await connectPostgres(url, { ssl: 'require', ca: given, max: 1 });
  try {
    const { rows } = await db.query<{ ssl: boolean }>(
      'SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()',
    );
    return rows[0]?.ssl === true;
  } finally {
    await db.close();
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the tracker's own connection on a real PostgreSQL", () => {
  it('connects encrypted with each address, without the authority, and says nothing on this computer', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const query of queries)
      expect(await encrypted(`${server.appUrl}${query}`, undefined), query).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it("with the server's authority, connects encrypted with each address", async () => {
    for (const query of queries)
      expect(await encrypted(`${server.appUrl}${query}`, ca), query).toBe(true);
  });

  it('with an authority that is not the server’s, refuses each address: the check is on', async () => {
    for (const query of queries)
      await expect(encrypted(`${server.appUrl}${query}`, notOurs), query).rejects.toThrow(
        /certificate/i,
      );
  });
});
