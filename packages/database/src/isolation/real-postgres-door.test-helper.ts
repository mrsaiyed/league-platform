// The two-league harness's door to step 2.202's throw-away PostgreSQL (step 2.208 part 2,
// T-685): what openTwoLeagues opens when ISOLATION_ON_REAL_POSTGRES=1 is set (see
// two-leagues.test-helper.ts). Never a hosted database: realPostgres refuses any address
// that is not this computer's.
//
// - The seed runs as the tables' owner (`postgres`, made as Supabase's is: no superuser,
//   bypasses the fence), on one session of its own, committed: the harness's runs open
//   their own connections and must see it.
// - The harness's database handle is a pool of the owner too, as PGlite's is its
//   superuser: the code-only run needs a login the fence does not bind, and `reset role`
//   must give back one that reads and deletes every row (database-rows.test-helper.ts).
//   To reach app_user as the app does, the owner grants itself app_user (SET, no INHERIT;
//   it holds ADMIN on it).
// - The fixed clock (harness_clock, as on PGlite) is made idempotently and put on every
//   connection's search path by the connection's own start-up options, so each pooled
//   connection answers harnessNow (T-685).
// - When the last world of this process closes, the grant is revoked and the clock's schema
//   dropped: no change to the server's roles or schema is left behind.
// - Names carry a run word (setUniqueRunWord): the server keeps what earlier files and
//   runs seeded, until `node scripts/real-postgres.mjs stop` removes it all.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inject } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import { connectPostgresDriver, type PostgresDriver } from '../migrations/postgres-driver.ts';
import { realPostgres } from '../real-postgres/real-postgres.test-helper.ts';
import { setUniqueRunWord, unique } from '../seed/seed-sql.ts';
import {
  harnessNow,
  person,
  profile,
  seededLeague,
  type TwoLeagues,
} from '../seed/two-leagues-seed.ts';

/** The one environment setting that opens the door. */
// Read by the repository's vitest.config.ts (settings are read only in config files, T-30).
export const throughTheDoor = inject('isolationDoor');

declare module 'vitest' {
  export interface ProvidedContext {
    /** ISOLATION_ON_REAL_POSTGRES=1 (T-685). */
    isolationDoor: boolean;
    /** REAL_POSTGRES_FOLDER, or '' for the usual folder. */
    realPostgresFolder: string;
  }
}

const clockPath = 'harness_clock,public,pg_catalog';

/** The clock's schema and functions, made once on the server (they answer one fixed time). */
async function makeClock(owner: PostgresDriver): Promise<void> {
  const at = new Date(harnessNow).toISOString();
  await owner.exec(`
    create schema if not exists harness_clock;
    create or replace function harness_clock.now() returns timestamptz
      language sql stable as $$ select '${at}'::timestamptz $$;
    create or replace function harness_clock.statement_timestamp() returns timestamptz
      language sql stable as $$ select '${at}'::timestamptz $$;
    grant usage on schema harness_clock to public;
    grant execute on function harness_clock.now() to public;
    grant execute on function harness_clock.statement_timestamp() to public;
  `);
  await owner.query(`select set_config('search_path', $1, false)`, [clockPath]);
}

/** The owner's address with the clock on every connection's search path. */
function withClock(url: string): string {
  const address = new URL(url);
  address.searchParams.set('options', `-c search_path=${clockPath}`);
  return address.toString();
}

let openWorlds = 0;

/** The grant and the clock gone again, once no world of this process is open. */
async function leaveNothingBehind(owner: PostgresDriver): Promise<void> {
  await owner.exec(
    'revoke app_user from current_user; drop schema if exists harness_clock cascade',
  );
}

/** Leagues A and B on 2.202's PostgreSQL, seeded as the tables' owner. Close it when done. */
export async function openTwoLeaguesOnRealPostgres(): Promise<TwoLeagues> {
  const server = realPostgres(inject('realPostgresFolder') || undefined);
  const ca = readFileSync(server.caFile, 'utf8');
  if (openWorlds === 0) setUniqueRunWord(randomBytes(3).toString('hex').replace(/^\d/, 'r'));
  const owner = await connectPostgresDriver(server.ownerUrl, { ca });
  let counted = false;
  try {
    await makeClock(owner);
    if (openWorlds === 0)
      await owner.exec('grant app_user to current_user with inherit false, set true');
    openWorlds += 1;
    counted = true;
    const shared = await person(owner, `${unique('both')}@example.test`, 'Shared', 'Person');
    const childProfileId = await profile(owner, shared.accountId, 'Shared', 'Child', 'guardian');
    const a = await seededLeague(owner, 'alpha', shared.accountId, childProfileId);
    const b = await seededLeague(owner, 'bravo', shared.accountId, childProfileId);
    const db = createDatabase({
      kind: 'postgres',
      url: withClock(server.ownerUrl),
      ca,
      maxConnections: 4,
    });
    return {
      pglite: owner,
      db,
      a,
      b,
      sharedAccountId: shared.accountId,
      close: async () => {
        await db.close();
        openWorlds -= 1;
        if (openWorlds === 0) await leaveNothingBehind(owner);
        await owner.close();
      },
    };
  } catch (error) {
    if (counted) openWorlds -= 1;
    if (counted && openWorlds === 0) await leaveNothingBehind(owner);
    await owner.close();
    throw error;
  }
}
