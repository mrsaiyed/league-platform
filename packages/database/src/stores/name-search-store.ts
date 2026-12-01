// The admin home's search box store (core's NameSearchStore), bound to one league scope.
import type { NameSearchStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { searchByName } from '../queries/index.ts';

export function nameSearchStore(scope: LeagueScope): NameSearchStore {
  return { byName: (words, kinds, limit) => searchByName(scope, words, kinds, limit) };
}
