// The standings module's store (core's StandingsStore), bound to one league scope.
import type { StandingsStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  binStandingsAdjustment,
  findRuledForfeitAdjustment,
  binStandingsCoinFlip,
  findBinnedStandingsAdjustment,
  insertStandingsAdjustment,
  insertStandingsCoinFlip,
  listStandingsAdjustments,
  listStandingsCoinFlips,
  listRoundGames,
  listTableTeams,
  lockSeasonStandings,
  moveGamesToStage,
  replaceSeasonPlayerTotals,
  replaceStandingsRows,
  restoreStandingsAdjustment,
} from '../queries/index.ts';

export function standingsStore(scope: LeagueScope): StandingsStore {
  return {
    lockSeason: (seasonId) => lockSeasonStandings(scope, seasonId),
    listTeams: (seasonId) => listTableTeams(scope, seasonId),
    listAdjustments: (seasonId) => listStandingsAdjustments(scope, seasonId),
    addAdjustment: (seasonId, adjustment) => insertStandingsAdjustment(scope, seasonId, adjustment),
    hadRuledForfeitAdjustments: (gameId) => findRuledForfeitAdjustment(scope, gameId),
    binAdjustment: (seasonId, adjustmentId) =>
      binStandingsAdjustment(scope, seasonId, adjustmentId),
    findBinnedAdjustment: (adjustmentId) => findBinnedStandingsAdjustment(scope, adjustmentId),
    restoreAdjustment: (seasonId, adjustmentId) =>
      restoreStandingsAdjustment(scope, seasonId, adjustmentId),
    listCoinFlips: (seasonId) => listStandingsCoinFlips(scope, seasonId),
    addCoinFlip: (seasonId, flip) => insertStandingsCoinFlip(scope, seasonId, flip),
    binCoinFlip: (seasonId, flipId) => binStandingsCoinFlip(scope, seasonId, flipId),
    replaceRows: (seasonId, rows) => replaceStandingsRows(scope, seasonId, rows),
    replaceTotals: (seasonId, totals) => replaceSeasonPlayerTotals(scope, seasonId, totals),
    listRoundGames: (seasonId, roundId) => listRoundGames(scope, seasonId, roundId),
    moveGamesToStage: (seasonId, gameIds, type) => moveGamesToStage(scope, seasonId, gameIds, type),
  };
}
