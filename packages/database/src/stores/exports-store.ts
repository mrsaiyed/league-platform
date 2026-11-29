// The exports module's store (core's ExportsStore, step 2.132), bound to one league scope.
import type { ExportsStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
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
  lockExportBuild,
  updateExport,
} from '../queries/index.ts';

export function exportsStore(scope: LeagueScope): ExportsStore {
  return {
    insert: (value) => insertExport(scope, value),
    find: (exportId) => findExport(scope, exportId),
    // The database's own clock decides (list-expired-exports.ts), not the caller's.
    listExpired: () => listExpiredExports(scope),
    list: () => listExports(scope),
    findFile: (exportId) => findExportFile(scope, exportId),
    lockForBuild: () => lockExportBuild(scope),
    save: (exportId, change, version) => updateExport(scope, exportId, change, version),
    teams: () => listExportTeams(scope),
    people: () => listExportPeople(scope),
    rosters: () => listExportRosters(scope),
    games: () => listExportGames(scope),
    statistics: () => listExportStatistics(scope),
    standings: () => listExportStandings(scope),
    settings: () => listExportSettings(scope),
  };
}
