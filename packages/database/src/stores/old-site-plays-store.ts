// The store of a game's plays from the old site (core's OldSitePlaysStore, step 2.284),
// bound to one league scope.
import type { OldSitePlaysStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { gameNotBinned, insertOldSitePlays, peopleAllThere } from '../queries/index.ts';

export function oldSitePlaysStore(scope: LeagueScope): OldSitePlaysStore {
  return {
    gameThere: (gameId) => gameNotBinned(scope, gameId),
    peopleThere: (personIds) => peopleAllThere(scope, personIds),
    insert: (value) => insertOldSitePlays(scope, value),
  };
}
