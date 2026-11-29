// The two-league harness's cases for a league's export (step 2.132, T-65): every query in
// ../queries for it. Imported by isolation-cases.test-helper.ts. The seeded league has a
// ready export whose file holds the league's marker.
import {
  findExport,
  findExportFile,
  insertExport,
  listExportGames,
  listExportPeople,
  listExportRosters,
  listExportSettings,
  listExportStandings,
  listExportStatistics,
  listExportTeams,
  updateExport,
} from '../queries/index.ts';
import { transactionOf } from '../db/transaction-scope.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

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
  name: "list the league's settings for its export",
  run: (scope) => listExportSettings(scope),
});
