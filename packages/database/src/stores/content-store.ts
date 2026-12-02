// The content module's store (core's ContentStore: awards, step 2.282), bound to one
// league scope.
import type { ContentStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  findAwardType,
  insertAward,
  insertAwardType,
  listAwardTypes,
  listKeptAwardNotes,
  seasonNotBinned,
  updateAwardTypeName,
} from '../queries/index.ts';

export function contentStore(scope: LeagueScope): ContentStore {
  return {
    listAwardTypes: () => listAwardTypes(scope),
    listKeptNotes: () => listKeptAwardNotes(scope),
    findAwardType: (awardTypeId) => findAwardType(scope, awardTypeId),
    insertAwardType: (type) => insertAwardType(scope, type),
    renameAwardType: (awardTypeId, name, version) =>
      updateAwardTypeName(scope, awardTypeId, name, version),
    insertAward: (award) => insertAward(scope, award),
    seasonThere: (seasonId) => seasonNotBinned(scope, seasonId),
  };
}
