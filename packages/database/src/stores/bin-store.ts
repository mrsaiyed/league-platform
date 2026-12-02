// The leagues module's bin store (core's BinStore), bound to one league scope.
import type { BinStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { peopleStore } from './people-store.ts';
import {
  findDivision,
  findGame,
  findPerson,
  findSeasonProgramId,
  findTeam,
  hasBinnedGamePart,
  listBinned,
  lockGamePartsShared,
  lockRowsShared,
  purgeBinned,
  purgeDeletedLeague,
  restoreBinnedGame,
  restoreBinnedPerson,
  setTeamBinned,
  findLineageRosterVisibility,
  setLineageRosterVisibility,
  seasonIsArchived,
} from '../queries/index.ts';

export function binStore(scope: LeagueScope): BinStore {
  return {
    list: () => listBinned(scope),
    seasonProgramId: (seasonId) => findSeasonProgramId(scope, seasonId),
    seasonArchived: (seasonId) => seasonIsArchived(scope, seasonId),
    findTeam: async (teamId) => {
      const team = await findTeam(scope, teamId);
      if (team === undefined) return undefined;
      const division =
        team.divisionId === null ? undefined : await findDivision(scope, team.divisionId);
      return {
        seasonId: team.seasonId,
        binned: team.binned,
        divisionInBin: division?.binned === true,
      };
    },
    findPerson: async (personId) => {
      const person = await findPerson(scope, personId, false);
      return person === undefined ? undefined : { binned: person.binned };
    },
    findGame: async (gameId) => {
      const game = await findGame(scope, gameId);
      if (game === undefined) return undefined;
      return {
        seasonId: game.seasonId,
        binned: game.binned,
        status: game.status,
        partInBin: await hasBinnedGamePart(scope, gameId),
      };
    },
    lockTeamDivisionShared: async (teamId) => {
      const divisionId = (await findTeam(scope, teamId))?.divisionId ?? null;
      if (divisionId !== null) await lockRowsShared(scope, 'divisions', [divisionId]);
    },
    lockGamePartsShared: async (gameId) => {
      await lockGamePartsShared(scope, gameId);
    },
    restoreTeam: async (teamId) => {
      const restored = await setTeamBinned(scope, teamId, false);
      if (restored === 'slug-taken') return 'short-name-taken';
      // S-259 (fix 5 of step 2.219): the roster setting is the lineage's, so a team back
      // from the bin is made to agree with it ("staff only" when any team of it says so).
      if (restored === true && (await findLineageRosterVisibility(scope, teamId)) === 'staff') {
        await setLineageRosterVisibility(scope, teamId, 'staff');
      }
      return restored;
    },
    restorePerson: (personId) => restoreBinnedPerson(scope, personId),
    // S-109: read and cleared as the people store does (one writer, record 065).
    firstChild: peopleStore(scope),
    restoreGame: (gameId) => restoreBinnedGame(scope, gameId),
    purge: (cutoff) => purgeBinned(scope, cutoff),
    purgeDeletedLeague: (cutoff) => purgeDeletedLeague(scope, cutoff),
  };
}
