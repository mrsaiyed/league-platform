// The two-league harness's cases for teams (step 2.18, T-65): every query in ../queries
// for them and every command of the same step. Imported by isolation-cases.test-helper.ts.
import {
  addHistoryToRoster,
  addToRoster,
  binTablePlayer as binTablePlayerCommand,
  changeRosterEntry,
  applyDivisionSuggestion as applyDivisionSuggestionCommand,
  checkDivisions as checkDivisionsCommand,
  readSeasonTravel as readSeasonTravelCommand,
  suggestDivisions as suggestDivisionsCommand,
  countTeamGames,
  createTeam,
  getTeam as getTeamCommand,
  listSchoolPlaces as listSchoolPlacesCommand,
  listRoster as listRosterCommand,
  listTablePlayers as listTablePlayersCommand,
  markLeft,
  putBackOnRoster,
  removeTeam,
  reorderRoster,
  reviewTablePlayer as reviewTablePlayerCommand,
  setTeamRosterVisibility,
  setTeamStatsVisibility,
  updateTeam as updateTeamCommand,
  markTeamLeft,
  undoTeamLeft,
} from '@srleagues/core';
import { randomUUID } from 'node:crypto';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import {
  deleteScoringSession,
  findRosterEntry,
  findTableEntry,
  findTeam,
  findTeamGames,
  insertRosterEntry,
  insertTeam,
  listLeftTeamsOfSeason,
  listTeamDivisionsOfSeason,
  listRoster,
  listScheduleTeams,
  listTablePlayersToReview,
  lockEntryJerseys,
  lockTableEntry,
  lockTeamGames,
  listStaffSeasonTeams,
  reviewTablePlayer,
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

// One team with its season (step 2.293): asked by id from the other league, refused and
// nothing of the target's team read.
registerCommandCase(getTeamCommand, harnessTx, {
  name: "read the target's team with its season",
  input: (target) => ({ teamId: target.teamId }),
});

// The divisions checked for long trips (step 2.357): asked for the other league's season,
// refused, and none of its teams' places or miles read.
registerCommandCase(checkDivisionsCommand, harnessTx, {
  name: "check the target's season's divisions for long trips",
  input: (target) => ({ seasonId: target.seasonId }),
});

// The schedule maker's travel (step 2.360): the other league's season, refused, no point read.
registerCommandCase(readSeasonTravelCommand, harnessTx, {
  name: "read the target season's travel for the schedule maker",
  input: (target) => ({ seasonId: target.seasonId }),
});

registerCommandCase(listSchoolPlacesCommand, harnessTx, {
  name: "list where the target season's schools are",
  input: (target) => ({ seasonId: target.seasonId }),
});

registerCommandCase(listRosterCommand, harnessTx, {
  name: "list the target team's roster",
  input: (target) => ({ teamId: target.teamId }),
});

// The review list of players added at a scorer's table (step 2.71): the target's walk-up
// was added at the target's final game and still waits for review.
registerIsolationCase({
  subject: listTablePlayersToReview,
  name: "list the target's season's players added at a scorer's table, to review",
  run: (scope, target) => listTablePlayersToReview(scope, target.seasonId),
});

registerIsolationCase({
  subject: findTableEntry,
  name: "find where the target's walk-up was added and whether it waits for review",
  run: (scope, target) => findTableEntry(scope, target.walkUpRosterEntryId),
});

registerIsolationCase({
  subject: reviewTablePlayer,
  name: "name and confirm the target's walk-up player",
  run: (scope, target) =>
    reviewTablePlayer(scope, target.walkUpRosterEntryId, 1, {
      firstName: 'Reviewed',
      lastName: 'Elsewhere',
      confirm: true,
    }),
});

// A Confirm with no name (step 2.278): with a name, the name's update (league-filtered,
// keyed by the entry's person) finds no person in the scope's league and undoes the whole
// review, so only this case shows the entry's own update naming the league.
registerIsolationCase({
  subject: reviewTablePlayer,
  name: "confirm the target's walk-up player without giving a name",
  run: (scope, target) =>
    reviewTablePlayer(scope, target.walkUpRosterEntryId, 1, { confirm: true }),
});

registerCommandCase(listTablePlayersCommand, harnessTx, {
  name: "list the target's season's players to review",
  input: (target) => ({ seasonId: target.seasonId }),
});

registerCommandCase(reviewTablePlayerCommand, harnessTx, {
  name: "name and confirm the target's walk-up player",
  input: (target) => ({
    rosterEntryId: target.walkUpRosterEntryId,
    version: 1,
    firstName: 'Reviewed',
    lastName: 'Elsewhere',
    confirm: true,
  }),
});

// The target's upcoming game, of the walk-up's team, is held by a scoring session, which
// keeps the walk-up out of the bin (S-261, step 2.278): its scorer has left it first.
registerCommandCase(binTablePlayerCommand, harnessTx, {
  name: "send the target's walk-up player to the bin, its team's scorer having left",
  arrange: (inTarget, target) =>
    deleteScoringSession(inTarget, target.upcomingGameId, target.scoringSessionId),
  input: (target) => ({ rosterEntryId: target.walkUpRosterEntryId, version: 1 }),
});

// "Send to the bin" locks the walk-up's team's games before reading lines (step 2.71, fix 1).
registerIsolationCase({
  subject: lockTeamGames,
  name: "lock the target team's games and read whether one is being scored",
  run: (scope, target) => lockTeamGames(scope, target.teamId, target.gameId),
});

// Every write of a walk-up takes the season's jersey lock before the entry (step 2.278,
// fix 1): it answers whether it found the entry, false in another league.
registerIsolationCase({
  subject: lockEntryJerseys,
  name: "take the season's jersey lock for the target's walk-up entry",
  run: (scope, target) => lockEntryJerseys(scope, target.walkUpRosterEntryId),
});

// And then the walk-up's entry, read again at the admin's version (step 2.278).
registerIsolationCase({
  subject: lockTableEntry,
  name: "lock the target's walk-up entry and read whether it still waits for review",
  run: (scope, target) => lockTableEntry(scope, target.walkUpRosterEntryId, 1),
});

// Divisions suggested by distance and Use these divisions (step 2.358): asked for the other
// league's season, refused; none of its divisions or teams' places read and none moved. The
// target's top level has a sub-division under it, which the suggestion refuses even in its
// own league, so both work on the level under the target's division: its sub-division.
registerCommandCase(suggestDivisionsCommand, harnessTx, {
  name: "suggest divisions by distance for the target's season",
  input: (target) => ({
    seasonId: target.seasonId,
    parentDivisionId: target.divisionId,
    count: 2,
    evenSizes: true,
  }),
});

registerCommandCase(applyDivisionSuggestionCommand, harnessTx, {
  name: "use a division suggestion on the target's sub-division level",
  input: (target) => ({
    seasonId: target.seasonId,
    parentDivisionId: target.divisionId,
    groups: [{ divisionId: target.subDivisionId, teamIds: [] }],
    teams: [],
    divisions: [{ divisionId: target.subDivisionId, version: 1 }],
  }),
});
