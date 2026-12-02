// Step 2.136: our staff's league actions (suspend, lift a suspension, take back a short
// name). As the removal's cases: a fresh league made by the run's account, put in the
// state the action starts from as the tables' owner, then acted on through the real
// store (staff-league-store.ts) in the run's own transaction, which the harness checks
// reaches no other league.
import {
  createLeague,
  liftSuspension,
  suspendLeague,
  takeBackShortName,
  type StaffLeagueTx,
} from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { staffLeagueStore } from '../league-making/staff-league-store.ts';
import { harnessTx, inFreshLeague, runAsApp, runInScope } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import { sessionOf } from './league-removal-cases.test-helper.ts';

const slug = 'harness-staff-league';

function staffTx(fresh: LeagueScope) {
  return (_scope: LeagueScope, jobs: StaffLeagueTx['jobs']): StaffLeagueTx => ({
    jobs,
    leagues: { isPlatformStaff: async () => fresh.accountId !== null },
    staffLeague: staffLeagueStore(sessionOf(fresh)),
  });
}

/** Runs `act` as the tables' owner in a fresh league made in `status`. */
function inStaffLeague<T>(
  scope: LeagueScope,
  status: string,
  act: (fresh: LeagueScope) => Promise<T>,
): Promise<T> {
  return inFreshLeague(scope, async (fresh) => {
    await runAsApp(createLeague, harnessTx, fresh, {
      slug,
      name: 'Harness staff league',
      timeZone: 'America/Chicago',
      audience: 'adult',
      ownerAccountId: scope.accountId,
      sportKey: 'basketball',
      firstSeason: { slug: 'harness-first', name: 'Harness first season' },
    });
    const trx = transactionOf(fresh);
    const { rows } = await sql<{ role: string }>`select current_user as role`.execute(trx);
    const role = rows[0]?.role ?? 'app_user';
    await sql`reset role`.execute(trx);
    try {
      await sql`update leagues set status = ${status} where id = ${fresh.leagueId}`.execute(trx);
      return await act(fresh);
    } finally {
      await sql`set local role ${sql.id(role)}`.execute(trx);
    }
  });
}

const asked = { typedSlug: slug, reason: 'Harness reason' };

registerIsolationCase({
  subject: suspendLeague,
  name: 'suspend a live league just made in a fresh league id, as our staff',
  run: (scope) =>
    inStaffLeague(scope, 'live', (fresh) =>
      runInScope(suspendLeague, staffTx(fresh), fresh, asked),
    ),
});

registerIsolationCase({
  subject: liftSuspension,
  name: 'lift the suspension of a league just made in a fresh league id, as our staff',
  run: (scope) =>
    inStaffLeague(scope, 'suspended', (fresh) =>
      runInScope(liftSuspension, staffTx(fresh), fresh, asked),
    ),
});

registerIsolationCase({
  subject: takeBackShortName,
  name: 'take back the short name of a league just made in a fresh league id, as our staff',
  run: (scope) =>
    inStaffLeague(scope, 'live', (fresh) =>
      runInScope(takeBackShortName, staffTx(fresh), fresh, {
        ...asked,
        newSlug: 'harness-staff-league-renamed',
      }),
    ),
});

// Fix 1 (M1, H1): a former name that still forwards, taken back; its forward goes and the
// name is kept from this league only.
registerIsolationCase({
  subject: takeBackShortName,
  name: 'take back a former short name of a league just made in a fresh league id, as our staff',
  run: (scope) =>
    inStaffLeague(scope, 'live', async (fresh) => {
      await sql`insert into league_slug_history (league_id, old_slug, expires_at)
        values (${fresh.leagueId}, 'harness-staff-former', now() + interval '1 year')`.execute(
        transactionOf(fresh),
      );
      return runInScope(takeBackShortName, staffTx(fresh), fresh, {
        ...asked,
        typedSlug: 'harness-staff-former',
      });
    }),
});
