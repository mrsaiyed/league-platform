// The games module's public reads (core's GamesReadStore, and the snapshot's
// GameSnapshotStore beside it), bound to one league scope.
import type { GameSnapshotStore } from '@srleagues/core';
import { publicSeasonStatuses } from './standings-read-store.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  findGame,
  findSeason,
  findGameCorrectedDate,
  findGameState,
  findOldSitePlays,
  findSavedGameState,
  findGameSideAsTeam,
  findGameTransferNotes,
  findSeasonSport,
  listGamePlayerLines,
  listGameTeams,
  listPeopleForDisplay,
  listResultsBeingCorrected,
  listSeasonStatKeys,
} from '../queries/index.ts';

/**
 * `seasonShown: false` (the tracker transfer only, step 2.348): a game of a season still
 * being set up is read too, as the transfer may bring history in before the season is
 * shown (T-884). Every page keeps the default.
 */
export function gamesReadStore(
  scope: LeagueScope,
  options: { readonly seasonShown?: false } = {},
): GameSnapshotStore {
  return {
    findGame: async (gameId) => {
      const game = await findGame(scope, gameId);
      if (game === undefined) return undefined;
      // A game of a season still being set up (or retired) is not there at all.
      const season = await findSeason(scope, game.seasonId);
      if (season === undefined) return undefined;
      if (options.seasonShown !== false && !publicSeasonStatuses.includes(season.status)) {
        return undefined;
      }
      const asTeam = await findGameSideAsTeam(scope, game.id);
      const notes = await findGameTransferNotes(scope, game.id);
      return {
        id: game.id,
        seasonId: game.seasonId,
        homeTeamId: game.homeTeamId,
        awayTeamId: game.awayTeamId,
        startsAt: game.startsAt,
        status: game.status,
        captureMode: game.captureMode,
        homeScore: game.homeScore,
        awayScore: game.awayScore,
        overtimePeriods: game.overtimePeriods,
        finalizedAt: game.finalizedAt,
        binned: game.binned,
        rules: game.format ?? season.rules,
        ...(asTeam === undefined ? {} : { sideAsTeam: asTeam }),
        ...(notes.dayNotRecorded ? { dayNotRecorded: true as const } : {}),
        ...(notes.forfeitOldScore === null ? {} : { forfeitOldScore: notes.forfeitOldScore }),
        ...(notes.ruledForfeitCounted ? { ruledForfeitCounted: true as const } : {}),
      };
    },
    // What the season keeps, as the statistics page reads it (standings-read-store.ts):
    // the list it names (a public season's) and its rules. Only the game's page asks.
    seasonStatistics: async (seasonId) => {
      // Its program's sport in the same read (step 2.291): a sport with no tracker shows no
      // box score.
      const season = await findSeasonSport(scope, seasonId);
      if (season === undefined) return undefined;
      const statKeys = (await listSeasonStatKeys(scope, seasonId)) ?? [];
      return {
        statKeys,
        rules: season.rules,
        ...(season.sportKey === undefined ? {} : { sportKey: season.sportKey }),
      };
    },
    teams: (teamIds) => listGameTeams(scope, teamIds),
    state: (gameId) => findGameState(scope, gameId),
    oldSitePlays: (gameId) => findOldSitePlays(scope, gameId),
    savedState: (gameId) => findSavedGameState(scope, gameId),
    lines: (gameId) => listGamePlayerLines(scope, gameId),
    people: (personIds) => listPeopleForDisplay(scope, personIds),
    correctedOn: (gameId) => findGameCorrectedDate(scope, gameId),
    resultBeingCorrected: async (gameId) =>
      (await listResultsBeingCorrected(scope, [gameId])).get(gameId),
  };
}
