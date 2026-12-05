// The imports module's store (core's ImportsStore), bound to one league scope.
import type { ImportsStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  findImport,
  findSeasonProgramId,
  insertImport,
  insertSourceTransferRecord,
  listPastFixtureImports,
  listSeasonNames,
  updateImport,
  seasonIsArchived,
} from '../queries/index.ts';

export function importsStore(scope: LeagueScope): ImportsStore {
  return {
    findSeason: async (seasonId) => {
      const programId = await findSeasonProgramId(scope, seasonId);
      return programId === undefined ? undefined : { programId };
    },
    seasonNames: (seasonId) => listSeasonNames(scope, seasonId),
    insert: (value) => insertImport(scope, value),
    insertSourceTransferRecord: (value) => insertSourceTransferRecord(scope, value),
    seasonArchived: (seasonId) => seasonIsArchived(scope, seasonId),
    find: (importId) => findImport(scope, importId),
    listPastFixtureImports: (seasonId) => listPastFixtureImports(scope, seasonId),
    save: (importId, change, version) => updateImport(scope, importId, change, version),
  };
}
