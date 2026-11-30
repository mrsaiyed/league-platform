// The leagues module's divisions store (core's DivisionsStore), bound to one league scope.
import type { DivisionsStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  findDivision,
  hasLiveSubdivisions,
  hasLiveTeams,
  insertDivision,
  listDivisions,
  lockRowsShared,
  lockRowToBin,
  setDivisionBinned,
  updateDivision,
} from '../queries/index.ts';

export function divisionsStore(scope: LeagueScope): DivisionsStore {
  return {
    find: (divisionId) => findDivision(scope, divisionId),
    list: (seasonId) => listDivisions(scope, seasonId),
    create: (division) => insertDivision(scope, division),
    update: (divisionId, change, version) => updateDivision(scope, divisionId, change, version),
    lockToBin: async (divisionId) => {
      await lockRowToBin(scope, 'divisions', divisionId);
    },
    lockShared: async (divisionId) =>
      (await lockRowsShared(scope, 'divisions', [divisionId])).includes(divisionId),
    setBinned: (divisionId, binned) => setDivisionBinned(scope, divisionId, binned),
    hasLiveSubdivisions: (divisionId) => hasLiveSubdivisions(scope, divisionId),
    hasLiveTeams: (divisionId) => hasLiveTeams(scope, divisionId),
  };
}
