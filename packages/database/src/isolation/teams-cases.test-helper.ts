// The two-league harness's cases for teams (step 2.18, T-65): every query in ../queries
// for them and every command of the same step. Imported by isolation-cases.test-helper.ts.
import {
  addHistoryToRoster,
  addToRoster,
  changeRosterEntry,
  countTeamGames,
  createTeam,
  listRoster as listRosterCommand,
  markLeft,
  putBackOnRoster,
  removeTeam,
  reorderRoster,
  setTeamRosterVisibility,
  setTeamStatsVisibility,
  updateTeam as updateTeamCommand,
  markTeamLeft,
  undoTeamLeft,
} from '@srleagues/core';
import { randomUUID } from 'node:crypto';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import {
  findRosterEntry,
  findTeam,
  findTeamGames,
  insertRosterEntry,
  insertTeam,
  listLeftTeamsOfSeason,
  listTeamDivisionsOfSeason,
  listRoster,
  listScheduleTeams,
  listStaffSeasonTeams,
  setTeamBinned,
  updateRosterEntry,
  updateTeam,
} from '../queries/index.ts';
import { harnessTx, registerCommandCase, runAsApp } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

// A case that writes needs a season of the scope's own league: a refusal naming the
// target's ids would be a leak. With none in sight (the run whose fence is set to
// another league) it uses an id that is nowhere.
async function ownSeasonId(scope: LeagueScope) {
  const row = await transactionOf(scope)
    .selectFrom('seasons')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .limit(1)
    .executeTakeFirst();
  return row?.id ?? randomUUID();
}

// A roster write needs a team and a person of the scope's own league (a refusal naming
// the target's ids would be a leak); with none in sight it uses ids that are nowhere.
async function ownTeamAndPerson(scope: LeagueScope) {
  const trx = transactionOf(scope);
  const team = await trx
    .selectFrom('teams')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .limit(1)
    .executeTakeFirst();
  const person = await trx
    .insertInto('people')
    .values({ league_id: scope.leagueId, first_name: 'Harness', last_name: 'Player' })
    .returning('id')
    .executeTakeFirst();
  return { teamId: team?.id ?? randomUUID(), personId: person?.id ?? randomUUID() };
}

registerIsolationCase({
  subject: findTeam,
  name: "find the target's team",
  run: (scope, target) => findTeam(scope, target.teamId),
});

registerIsolationCase({
  subject: findTeamGames,
  name: "count the target team's games",
  run: (scope, target) => findTeamGames(scope, target.teamId),
});

registerIsolationCase({
  subject: listScheduleTeams,
  name: "name the target's season's teams for the schedule grid, those in the bin too",
  run: (scope, target) => listScheduleTeams(scope, target.seasonId),
});

registerIsolationCase({
  subject: listLeftTeamsOfSeason,
  // The target's team marked as left, a fixed time, so there is something to reach.
  arrange: (scope, target) =>
    transactionOf(scope)
      .updateTable('teams')
      .set({ left_at: '2026-01-01T00:00:00Z' })
      .where('league_id', '=', scope.leagueId)
      .where('id', '=', target.teamId)
      .execute(),
  name: "say which of the target's season's teams have left the league",
  run: (scope, target) => listLeftTeamsOfSeason(scope, target.seasonId, [target.teamId]),
});

registerIsolationCase({
  subject: listTeamDivisionsOfSeason,
  name: "read the divisions of the target's season's teams (step 2.74 part 2)",
  run: (scope, target) =>
    listTeamDivisionsOfSeason(scope, target.seasonId, [target.teamId, target.opponentId]),
});

registerIsolationCase({
  subject: insertTeam,
  name: "add a team to a season of the scope's league",
  run: async (scope) =>
    insertTeam(scope, {
      seasonId: await ownSeasonId(scope),
      divisionId: null,
      slug: 'harness-team',
      name: 'Harness team',
      color: null,
      statsVisibility: 'everyone',
    }),
});

registerIsolationCase({
  subject: updateTeam,
  name: "rename the target's team",
  run: (scope, target) => updateTeam(scope, target.teamId, { name: 'Harness renamed' }, 1),
});

registerIsolationCase({
  subject: setTeamBinned,
  name: "move the target's team to the bin",
  run: (scope, target) => setTeamBinned(scope, target.teamId, true),
});

registerCommandCase(createTeam, harnessTx, {
  name: "add a team to the target's season",
  input: (target) => ({
    seasonId: target.seasonId,
    name: 'Harness team',
    shortName: 'harness-team',
    statsVisibility: 'everyone',
  }),
});

registerCommandCase(updateTeamCommand, harnessTx, {
  name: "rename the target's team",
  input: (target) => ({ teamId: target.teamId, version: 1, name: 'Harness renamed' }),
});

registerCommandCase(markTeamLeft, harnessTx, {
  name: "mark the target's team as having left the league",
  input: (target) => ({ teamId: target.teamId, version: 1 }),
});

registerCommandCase(undoTeamLeft, harnessTx, {
  name: "take off the mark of the target's team having left",
  input: (target) => ({ teamId: target.teamId, version: 1 }),
});

registerCommandCase(countTeamGames, harnessTx, {
  name: "count the target team's games",
  input: (target) => ({ teamId: target.teamId }),
});

// A team with games stays out of the bin (A-17), and the target's team has some: in the
// scope's own league its games and its season's draft are emptied first, so the control
// run reaches the team (in another league the fence leaves the target's rows as they are).
registerIsolationCase({
  subject: removeTeam,
  name: "move the target's team to the bin once it has no games",
  run: async (scope, target) => {
    const trx = transactionOf(scope);
    // Cancelled games hold no team; a scored game cannot go to the bin, but it can be cancelled.
    await trx
      .updateTable('games')
      .set({ status: 'cancelled', home_score: null, away_score: null, finalized_at: null })
      .where('league_id', '=', scope.leagueId)
      .where((eb) =>
        eb.or([eb('home_team_id', '=', target.teamId), eb('away_team_id', '=', target.teamId)]),
      )
      .execute();
    await trx
      .updateTable('schedule_drafts')
      .set({ changes: { version: 1, changes: [] } })
      .where('league_id', '=', scope.leagueId)
      .execute();
    return runAsApp(removeTeam, harnessTx, scope, { teamId: target.teamId });
  },
});

registerCommandCase(setTeamRosterVisibility, harnessTx, {
  name: "keep the target team's roster to its staff",
  input: (target) => ({ teamId: target.teamId, version: 1, rosterVisibility: 'staff' }),
});

registerCommandCase(setTeamStatsVisibility, harnessTx, {
  name: "set who sees the target team's numbers",
  input: (target) => ({ teamId: target.teamId, version: 1, statsVisibility: 'everyone' }),
});

registerIsolationCase({
  subject: findRosterEntry,
  name: "find the target's roster entry",
  run: (scope, target) => findRosterEntry(scope, target.rosterEntryId),
});

registerIsolationCase({
  subject: listRoster,
  name: "list the target team's roster",
  run: (scope, target) => listRoster(scope, target.teamId),
});

registerIsolationCase({
  subject: listStaffSeasonTeams,
  name: "list the teams of the target's season, as Admin → Teams lists them",
  run: (scope, target) => listStaffSeasonTeams(scope, target.seasonId),
});

registerIsolationCase({
  subject: insertRosterEntry,
  name: "put a person on a team of the scope's league",
  run: async (scope) => {
    const { teamId, personId } = await ownTeamAndPerson(scope);
    return insertRosterEntry(scope, {
      teamId,
      personId,
      jerseyNumber: '9',
      role: 'player',
      joinedOn: null,
    });
  },
});

registerIsolationCase({
  subject: updateRosterEntry,
  name: "mark the target's roster entry as left",
  run: (scope, target) =>
    updateRosterEntry(scope, target.rosterEntryId, { leftOn: '2026-12-01' }, 1),
});

// The target's person who left (so not on a roster now), and its one roster entry.
registerCommandCase(addToRoster, harnessTx, {
  name: "put the target's former player back on the target's team",
  input: (target) => ({ teamId: target.teamId, personId: target.formerPlayerId }),
});

registerCommandCase(addHistoryToRoster, harnessTx, {
  name: "bring the target's former player back onto the target's team as history",
  input: (target) => ({ teamId: target.teamId, personId: target.formerPlayerId }),
});

registerCommandCase(changeRosterEntry, harnessTx, {
  name: "change the number of the target's roster entry",
  input: (target) => ({ rosterEntryId: target.rosterEntryId, version: 1, jerseyNumber: '24' }),
});

registerCommandCase(reorderRoster, harnessTx, {
  name: "reorder the target team's roster",
  // The command wants every open entry on the team: the regular player and the walk-up.
  input: (target) => ({
    teamId: target.teamId,
    rosterEntryIds: [target.walkUpRosterEntryId, target.rosterEntryId],
  }),
});

registerCommandCase(markLeft, harnessTx, {
  name: "mark the target's roster entry as left",
  // The day the target joined: not after the league's today, whenever the harness runs.
  input: (target) => ({ rosterEntryId: target.rosterEntryId, version: 1, leftOn: '2026-11-01' }),
});

registerCommandCase(putBackOnRoster, harnessTx, {
  name: "put the target's former player back on the target's team (marked as left by mistake)",
  input: (target) => ({
    teamId: target.teamId,
    rosterEntryId: target.formerRosterEntryId,
    version: 1,
  }),
});

registerCommandCase(listRosterCommand, harnessTx, {
  name: "list the target team's roster",
  input: (target) => ({ teamId: target.teamId }),
});
