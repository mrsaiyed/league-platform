// The two-league harness's cases for a league's export (step 2.132, T-65): every query in
// ../queries for it. Imported by isolation-cases.test-helper.ts. The seeded league has a
// ready export whose file holds the league's marker.
import {
  findExport,
  findExportFile,
  insertExport,
  listExpiredExports,
  listExports,
  listExportGames,
  listExportPeople,
  listExportRosters,
  listExportSettings,
  listExportStandings,
  listExportStatistics,
  listExportTeams,
  updateExport,
} from '../queries/index.ts';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { downloadExport, listMyExports, requestExport } from '@srleagues/core';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import { moveOwnLeagueRowLast } from './public-schedule-cases.test-helper.ts';

registerIsolationCase({
  subject: findExport,
  name: "find the target's export",
  run: (scope, target) => findExport(scope, target.exportId),
});

registerIsolationCase({
  subject: findExportFile,
  name: "read the target's export file",
  run: (scope, target) => findExportFile(scope, target.exportId),
});

registerIsolationCase({
  subject: insertExport,
  // As the request command will: for the scope's own league's owner, never the target's.
  name: "ask for an export with the target's request key",
  run: async (scope, target) => {
    const own = await transactionOf(scope)
      .selectFrom('leagues')
      .select('owner_account_id')
      .where('id', '=', scope.leagueId)
      .executeTakeFirstOrThrow();
    return insertExport(scope, {
      accountId: own.owner_account_id,
      requestKey: `${target.marker}-export`,
    });
  },
});

registerIsolationCase({
  subject: listExpiredExports,
  // The target's older export ended an hour ago by the database's clock (two-leagues) and
  // long before this one, so a leak would list it (T-558).
  name: "list the exports past their 24 hours, the target's among them if it leaked",
  run: (scope) => listExpiredExports(scope, new Date('2100-01-01T00:00:00Z')),
});

registerIsolationCase({
  subject: listExports,
  // Everyone's exports of the league, for the Export page (step 2.132, builder 3).
  name: "list the league's exports, the target's among them if it leaked",
  run: (scope) => listExports(scope),
});

registerIsolationCase({
  subject: updateExport,
  name: "expire the target's export",
  run: (scope, target) => updateExport(scope, target.exportId, { status: 'expired' }, 1),
});

registerIsolationCase({
  subject: listExportTeams,
  name: "list the league's teams for its export",
  run: (scope) => listExportTeams(scope),
});

registerIsolationCase({
  subject: listExportPeople,
  name: "list the league's people for its export",
  run: (scope) => listExportPeople(scope),
});

registerIsolationCase({
  subject: listExportRosters,
  name: "list the league's rosters for its export",
  run: (scope) => listExportRosters(scope),
});

registerIsolationCase({
  subject: listExportGames,
  name: "list the league's games for its export",
  run: (scope) => listExportGames(scope),
});

registerIsolationCase({
  subject: listExportStatistics,
  name: "list the league's statistics for its export",
  run: (scope) => listExportStatistics(scope),
});

registerIsolationCase({
  subject: listExportStandings,
  name: "list the league's standings for its export",
  run: (scope) => listExportStandings(scope),
});

registerIsolationCase({
  subject: listExportSettings,
  name: "list the league's settings and site texts for its export, its row moved last",
  // Step 2.285: the target's own About names it, so a read of its league row says so.
  arrange: async (inTarget: LeagueScope) => {
    await transactionOf(inTarget)
      .updateTable('leagues')
      .set({ site_about: sql<string>`'About ' || name` })
      .where('id', '=', inTarget.leagueId)
      .execute();
  },
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return listExportSettings(scope);
  },
});

registerCommandCase(requestExport, harnessTx, {
  name: "ask for an export with the target's request key",
  input: (target) => ({ requestKey: `${target.marker}-export` }),
});

registerCommandCase(downloadExport, harnessTx, {
  name: "collect the target's export",
  input: (target) => ({ exportId: target.exportId }),
});

registerCommandCase(listMyExports, harnessTx, {
  // The Export page's list (builder 3). Its query is cased alone above (`listExports`, no
  // account filter); this runs the read whole, in the scope's league, as the app does.
  name: "list the scope's account's exports, the target's among them if it leaked",
  input: () => ({}),
});
