// The teams module's store (core's TeamsStore), bound to one league scope.
import type { TeamsStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  findDivision,
  findLeagueToday,
  findPerson,
  findRosterEntry,
  findTableEntry,
  listTablePlayersToReview,
  lockTableEntry,
  lockTeamGames,
  removeTablePlayer,
  reviewTablePlayer,
  findScheduleDraft,
  findLineageRosterVisibility,
  findLineageTeamIds,
  setLineageRosterVisibility,
  findSeasonProgramId,
  findSeasonRules,
  lockLeagueRow,
  lockRowsShared,
  lockRowToBin,
  seasonIsArchived,
  findTeam,
  findTeamGames,
  insertRosterEntry,
  insertTeam,
  listRoster,
  listSettingValues,
  updateRosterEntry,
  setTeamBinned,
  updateTeam,
} from '../queries/index.ts';

export function teamsStore(scope: LeagueScope): TeamsStore {
  return {
    // The league level only: no program or season is named, so only the league's row comes back.
    leagueSettingRows: (key) => listSettingValues(scope, key, {}),
    find: (teamId) => findTeam(scope, teamId),
    create: (team) => insertTeam(scope, team),
    update: (teamId, change, version) => updateTeam(scope, teamId, change, version),
    lockToBin: async (teamId) => {
      await lockRowToBin(scope, 'teams', teamId);
    },
    lockPersonShared: async (personId) =>
      (await lockRowsShared(scope, 'people', [personId])).includes(personId),
    lockDivisionShared: async (divisionId) =>
      (await lockRowsShared(scope, 'divisions', [divisionId])).includes(divisionId),
    setBinned: async (teamId, binned) => {
      const done = await setTeamBinned(scope, teamId, binned);
      // Only bringing a team back can meet its lineage, and that is the bin store's.
      if (done === 'lineage-taken') throw new Error('teams_one_per_lineage');
      return done;
    },
    games: async (teamId, seasonId) => ({
      ...(await findTeamGames(scope, teamId)),
      draftChanges: (await findScheduleDraft(scope, seasonId))?.changes ?? null,
    }),
    findPerson: async (personId) => {
      const person = await findPerson(scope, personId, false);
      return person === undefined ? undefined : { id: person.id, binned: person.binned };
    },
    findRosterEntry: (entryId) => findRosterEntry(scope, entryId),
    listRoster: (teamId) => listRoster(scope, teamId),
    addRosterEntry: (entry) => insertRosterEntry(scope, entry),
    updateRosterEntry: (entryId, change, version) =>
      updateRosterEntry(scope, entryId, change, version),
    leagueToday: async () => {
      const today = await findLeagueToday(scope);
      if (today === undefined) throw new Error('teams store: the league is not there.');
      return today;
    },
    seasonRules: (seasonId) => findSeasonRules(scope, seasonId),
    lockLeague: async () => {
      if ((await lockLeagueRow(scope)) === undefined) {
        throw new Error('teams store: the league is not there.');
      }
    },
    lineageRosterVisibility: (teamId) => findLineageRosterVisibility(scope, teamId),
    lineageTeamIds: (teamId) => findLineageTeamIds(scope, teamId),
    setLineageRosterVisibility: (teamId, rosterVisibility) =>
      setLineageRosterVisibility(scope, teamId, rosterVisibility),
    seasonProgramId: (seasonId) => findSeasonProgramId(scope, seasonId),
    seasonArchived: (seasonId) => seasonIsArchived(scope, seasonId),
    listTablePlayers: (seasonId) => listTablePlayersToReview(scope, seasonId),
    findTableEntry: (entryId) => findTableEntry(scope, entryId),
    reviewTablePlayer: (entryId, version, review) =>
      reviewTablePlayer(scope, entryId, version, review),
    // As the table's own take-off, but never with a line in any game, this one too (S-45),
    // nor while a game of the team is live or still has its scoring session: a phone may
    // still send their taps (S-261). Locks in one order (step 2.278): the team's games,
    // then the entry, read again at the admin's version, then the person
    // (remove-table-player.ts); the lines are read after all three.
    binTablePlayer: async (entryId, personId, gameId, teamId, version) => {
      const games = await lockTeamGames(scope, teamId, gameId);
      if (games === 'not-found') return 'failed';
      if (games === 'going') return 'game-going';
      if (!(await lockTableEntry(scope, entryId, version))) return 'changed-since-read';
      const removed = await removeTablePlayer(scope, entryId, personId, gameId, true);
      if (removed === 'removed' || removed === 'failed') return removed;
      return removed === 'has-lines' || removed === 'in-box-score' ? 'has-lines' : 'failed';
    },
    findDivision: async (divisionId) => {
      const division = await findDivision(scope, divisionId);
      return division === undefined
        ? undefined
        : { seasonId: division.seasonId, binned: division.binned };
    },
  };
}
