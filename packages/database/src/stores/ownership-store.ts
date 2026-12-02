// The access module's OwnershipStore (core, O-7, step 2.133 part 3), bound to one league
// scope: the league row's owner and its open offer (0042).
import type { OwnershipStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  endOwnershipOffer,
  handOverLeague,
  lockLeagueOwnership,
  lockOwnershipAccounts,
  openOwnershipOffer,
  readLeagueOwnership,
} from '../queries/index.ts';

export function ownershipStore(scope: LeagueScope): OwnershipStore {
  return {
    lockOwnership: () => lockLeagueOwnership(scope),
    readOwnership: () => readLeagueOwnership(scope),
    lockAccounts: () => lockOwnershipAccounts(scope),
    offerOwnership: (to, stays) => openOwnershipOffer(scope, to, stays),
    endOwnershipOffer: (to) => endOwnershipOffer(scope, to),
    handOver: (from, to) => handOverLeague(scope, from, to),
  };
}
