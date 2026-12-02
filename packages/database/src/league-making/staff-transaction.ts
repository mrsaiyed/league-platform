// The transaction port of our staff's league actions (step 2.136, T-911): one
// transaction of the MIGRATION login set to the context's league and account, as
// removalTransaction is (record 063), because the security log belongs to the tables'
// owner and app_user cannot reach it. Our staff member is staff for this run only, in
// memory (`platformStaff`), as the tool names them: no grant is written. A changed
// state or short name queues the clearing of the league's kept pages (the leagues
// events' handlers, given by the caller), into the jobs table of the transaction's league.
import type { StaffLeagueTx, TransactionRunner } from '@srleagues/core';
import type { MigrationDriver } from '../migrations/index.ts';
import { staffLeagueStore } from './staff-league-store.ts';

export function staffTransaction(
  login: MigrationDriver,
  platformStaff: readonly string[],
): TransactionRunner<StaffLeagueTx> {
  return (context, work) =>
    login.transaction(async (session) => {
      // The clear refusal first on a login that does not see past row-level security
      // (0005), as the 0017 functions do, not a bare error at the log's insert.
      await session.query('select public.require_view_of_every_league()');
      await session.query(
        "select set_config('app.league_id', $1, true), set_config('app.account_id', $2, true)",
        [context.leagueId, context.accountId ?? ''],
      );
      return work({
        jobs: {
          enqueue: async (job) => {
            await session.query(
              `insert into public.jobs (league_id, type, ids)
               values (public.current_league_id(), $1, $2::jsonb)`,
              [job.type, JSON.stringify(job.ids)],
            );
          },
        },
        leagues: {
          isPlatformStaff: async () =>
            context.accountId !== null && platformStaff.includes(context.accountId),
        },
        staffLeague: staffLeagueStore(session),
      });
    });
}
