// THE DOOR (step 2.208 part 2, T-685): with ISOLATION_ON_REAL_POSTGRES=1 in the environment,
// openTwoLeagues opens the leagues on step 2.202's throw-away PostgreSQL instead of PGlite
// (seeded as the tables' owner, the fixed clock on every connection: real-postgres-door.
// test-helper.ts). Start the server first (`node scripts/real-postgres.mjs start`) and run
// one file at a time: ISOLATION_ON_REAL_POSTGRES=1 npx vitest run --no-file-parallelism
// packages/database/src/isolation. Without the setting nothing here changes.
//
// Two made-up leagues, A and B, for the two-league isolation harness (T-65). Each
// has a row in every league table and its own people (owner, member, the member's
// profile). Every text written for a league carries that league's marker word
// (`alpha` or `bravo`): names, short names, emails, reasons, summaries, so the
// harness can spot a leak of it even in a result that carries no id.
//
// One more account holds a role in both leagues, with its own profile and a
// child's. Its texts carry neither marker: it is not either league's to hide. The
// child is a person in both leagues, and each league's record of them is its own.
import type { PGlite } from '@electric-sql/pglite';
import { createDatabase } from '../db/create-database.ts';
import { freshSchema, unique } from '../schema/schema.test-helper.ts';
import { openTwoLeaguesOnRealPostgres, throughTheDoor } from './real-postgres-door.test-helper.ts';
import {
  harnessNow,
  person,
  profile,
  seededLeague,
  type TwoLeagues,
} from '../seed/two-leagues-seed.ts';

export * from '../seed/two-leagues-seed.ts';
export { throughTheDoor } from './real-postgres-door.test-helper.ts';

/**
 * Fixes SQL's clock too (step 2.224, D-M1): `now()` named in a query answers harnessNow
 * (and `statement_timestamp()`, since part 2: find-game-ended-ago.ts),
 * through a function of that name in a schema searched before PostgreSQL's own, so no
 * case's result depends on the day the tests run. Set before the leagues are seeded, so
 * what the seed dates from now() (an invitation's expiry, a job's lease) dates from it
 * too. Column defaults are bound to PostgreSQL's own now() and keep the real time.
 */
async function fixClock(pglite: PGlite) {
  const at = new Date(harnessNow).toISOString();
  await pglite.exec(`
    create schema harness_clock;
    create function harness_clock.now() returns timestamptz
      language sql stable as $$ select '${at}'::timestamptz $$;
    grant usage on schema harness_clock to public;
    grant execute on function harness_clock.now() to public;
    create function harness_clock.statement_timestamp() returns timestamptz
      language sql stable as $$ select '${at}'::timestamptz $$;
    grant execute on function harness_clock.statement_timestamp() to public;
    select set_config('search_path',
      'harness_clock, ' || current_setting('search_path') || ', pg_catalog', false);
  `);
}

/** A fresh database holding leagues A and B. Close it when done. */
export async function openTwoLeagues(): Promise<TwoLeagues> {
  if (throughTheDoor) return openTwoLeaguesOnRealPostgres();
  const pglite = await freshSchema();
  await fixClock(pglite);
  const shared = await person(pglite, `${unique('both')}@example.test`, 'Shared', 'Person');
  const childProfileId = await profile(pglite, shared.accountId, 'Shared', 'Child', 'guardian');
  const a = await seededLeague(pglite, 'alpha', shared.accountId, childProfileId);
  const b = await seededLeague(pglite, 'bravo', shared.accountId, childProfileId);
  const db = createDatabase({ kind: 'pglite', pglite });
  return {
    pglite,
    db,
    a,
    b,
    sharedAccountId: shared.accountId,
    close: async () => {
      await db.close();
      await pglite.close();
    },
  };
}
