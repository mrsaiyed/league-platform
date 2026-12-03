// The content module's store (core's ContentStore: awards, step 2.282; sponsors, step
// 2.283), bound to one
// league scope.
import type { ContentStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  addAwardType,
  awardTypeInUse,
  clearAwardNote,
  findGivenAward,
  insertGivenAward,
  listAwardChoices,
  listGivenAwards,
  listSeasonAwards,
  listSettingValues,
  findLeagueAudience,
  markAwardRemoved,
  removeAwardType,
  updateAwardWinner,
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
    addAwardType: (type) => addAwardType(scope, type),
    awardTypeInUse: (awardTypeId) => awardTypeInUse(scope, awardTypeId),
    removeAwardType: (awardTypeId, version) => removeAwardType(scope, awardTypeId, version),
    listGivenAwards: (seasonId) => listGivenAwards(scope, seasonId),
    awardChoices: (seasonId) => listAwardChoices(scope, seasonId),
    seasonAwardRows: (seasonId) => listSeasonAwards(scope, seasonId),
    leagueAudience: () => findLeagueAudience(scope),
    leagueSettingRows: async (key) =>
      (await listSettingValues(scope, key, {})).filter((row) => row.level === 'league'),
    findAward: (awardId) => findGivenAward(scope, awardId),
    giveAward: (award) => insertGivenAward(scope, award),
    changeAward: (awardId, winner, version) => updateAwardWinner(scope, awardId, winner, version),
    removeAward: (awardId, version) => markAwardRemoved(scope, awardId, version),
    seasonThere: (seasonId) => seasonNotBinned(scope, seasonId),
    seasonHoldsAll: (seasonId, parts) => seasonHoldsAll(scope, seasonId, parts),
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
