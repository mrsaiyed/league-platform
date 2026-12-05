// The logos' store (core's LogosStore, step 2.274), bound to one league scope.
import type { LogosStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  findLogo,
  putLogo,
  putSponsorLogo,
  removeLogo,
  removeSponsorLogo,
} from '../queries/index.ts';

export function logosStore(scope: LeagueScope): LogosStore {
  return {
    find: (teamId) => findLogo(scope, teamId),
    put: (logo) => putLogo(scope, logo),
    remove: (teamId) => removeLogo(scope, teamId),
    putSponsor: (logo) => putSponsorLogo(scope, logo),
    removeSponsor: (sponsorId) => removeSponsorLogo(scope, sponsorId),
  };
}
