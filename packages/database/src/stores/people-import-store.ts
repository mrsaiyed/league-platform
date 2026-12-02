// The people-and-teams import's store (core's PeopleImportStore, step 2.75), bound to one
// league scope.
import type { PeopleImportStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { erasePeoplePreviews, removeImportedPeople } from '../queries/index.ts';

export function peopleImportStore(scope: LeagueScope): PeopleImportStore {
  return {
    removeImported: (created) => removeImportedPeople(scope, created),
    eraseOldPreviews: () => erasePeoplePreviews(scope, 'older-than-lifetime'),
  };
}
