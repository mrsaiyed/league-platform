// The content module's store (core's ContentStore: awards, step 2.282; sponsors, step
// 2.283), bound to one
// league scope.
import type { ContentStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  clearAwardNote,
  currentContentSeason,
  findAwardType,
  findSponsor,
  insertAward,
  insertAwardType,
  insertSponsor,
  insertTransferredSponsor,
  listAwardTypes,
  listKeptAwardNotes,
  listSponsors,
  removeSponsor,
  seasonHoldsAll,
  seasonHoldsDivisions,
  seasonNotBinned,
  setSponsorOrder,
  updateAwardTypeName,
  updateSponsor,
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
    clearAwardNote: (awardId) => clearAwardNote(scope, awardId),
    seasonThere: (seasonId) => seasonNotBinned(scope, seasonId),
    seasonHoldsAll: (seasonId, parts) => seasonHoldsAll(scope, seasonId, parts),
    currentSeason: () => currentContentSeason(scope),
    listSponsors: (seasonId) => listSponsors(scope, seasonId),
    findSponsor: (sponsorId) => findSponsor(scope, sponsorId),
    insertTransferredSponsor: (sponsor) => insertTransferredSponsor(scope, sponsor),
    addSponsor: (sponsor) => insertSponsor(scope, sponsor),
    updateSponsor: (sponsorId, change, version) => updateSponsor(scope, sponsorId, change, version),
    removeSponsor: (sponsorId, version) => removeSponsor(scope, sponsorId, version),
    setSponsorOrder: (sponsorId, sortOrder) => setSponsorOrder(scope, sponsorId, sortOrder),
    seasonHoldsDivisions: (seasonId, divisionIds) =>
      seasonHoldsDivisions(scope, seasonId, divisionIds),
  };
}
