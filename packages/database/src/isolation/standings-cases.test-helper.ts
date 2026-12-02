// The two-league harness's cases for standings (step 2.24, T-65): every query in
// ../queries for them, the rebuild command, and the handlers that rebuild a season
// when a game is decided or reopened. The season's results the games module gives
// them have their cases in games-cases.test-helper.ts. Imported by
// isolation-cases.test-helper.ts.
import {
  addAdjustment,
  awardGame,
  clearLeagueOnSettingChanged,
  clearLeagueOnStatusChanged,
  clearPagesOnGameFinalized,
  clearPagesOnGameReopened,
  overturnResult,
  gameFinalized,
  gameReopened,
  keepRuledForfeitAdjustments,
  leagueSettingChanged,
  leagueStatusChanged,
  listAdjustments,
  markPlayoffRound,
  rebuildOnGameFinalized,
  rebuildOnGameReopened,
  rebuildStandings,
  recordCoinFlip,
  removeAdjustment,
  restoreAdjustment,
  removeCoinFlip,
} from '@srleagues/core';
import type { PlayerSeasonTotals, StandingsRow } from '@srleagues/sports';
import {
  binRuledForfeitAdjustments,
  binStandingsAdjustment,
  findBinnedStandingsAdjustment,
  findRuledForfeitAdjustment,
  binStandingsCoinFlip,
  insertStandingsAdjustment,
  insertStandingsCoinFlip,
  listStandingsAdjustments,
  listStandingsCoinFlips,
  listPlayoffRounds,
  listRoundGames,
  listTableTeams,
  moveGamesToStage,
  replaceSeasonPlayerTotals,
  replaceStandingsRows,
  restoreStandingsAdjustment,
} from '../queries/index.ts';
import {
  harnessTx,
  registerCommandCase,
  registerHandlerCase,
} from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import { harnessNow, type LeagueRecords } from './two-leagues.test-helper.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

// Queries -----------------------------------------------------------------------------

registerIsolationCase({
  subject: listTableTeams,
  name: "list the target's season's teams",
  run: (scope, target) => listTableTeams(scope, target.seasonId),
});

registerIsolationCase({
  subject: listRoundGames,
  name: "list the games of the target's round (step 2.302)",
  run: (scope, target) => listRoundGames(scope, target.seasonId, target.roundId),
});

registerIsolationCase({
  subject: listPlayoffRounds,
  name: "list the target's season's rounds with whether each is marked Playoffs (step 2.302)",
  run: (scope, target) => listPlayoffRounds(scope, target.seasonId),
});

registerIsolationCase({
  subject: moveGamesToStage,
  name: "move the target's game to its season's playoff stage (step 2.302)",
  run: (scope, target) => moveGamesToStage(scope, target.seasonId, [target.gameId], 'playoff'),
});

registerIsolationCase({
  subject: listStandingsAdjustments,
  name: "list the target's season's adjustments",
  run: (scope, target) => listStandingsAdjustments(scope, target.seasonId),
});

registerIsolationCase({
  subject: insertStandingsAdjustment,
  name: "add an adjustment for the target's team",
  run: (scope, target) =>
    insertStandingsAdjustment(scope, target.seasonId, {
      teamId: target.teamId,
      wins: 1,
      losses: 0,
      ties: 0,
      points: 0,
      reason: 'Won by ruling',
      accountId: scope.accountId ?? '',
    }),
});

registerIsolationCase({
  subject: binStandingsAdjustment,
  name: "bin the target's adjustment",
  run: (scope, target) =>
    binStandingsAdjustment(scope, target.seasonId, target.standingsAdjustmentId),
});

registerIsolationCase({
  subject: findBinnedStandingsAdjustment,
  name: "find the target's adjustment in the bin",
  run: (scope, target) => findBinnedStandingsAdjustment(scope, target.binnedAdjustmentId),
});

registerIsolationCase({
  subject: restoreStandingsAdjustment,
  name: "bring the target's adjustment back from the bin",
  run: (scope, target) =>
    restoreStandingsAdjustment(scope, target.seasonId, target.binnedAdjustmentId),
});

registerIsolationCase({
  subject: listStandingsCoinFlips,
  name: "list the target's season's coin flips",
  run: (scope, target) => listStandingsCoinFlips(scope, target.seasonId),
});

registerIsolationCase({
  subject: insertStandingsCoinFlip,
  name: "record a coin flip for the target's teams",
  run: (scope, target) =>
    insertStandingsCoinFlip(scope, target.seasonId, {
      teamIds: [target.levelTeamIds[1], target.levelTeamIds[0]],
      method: 'by-hand',
      note: null,
      accountId: scope.accountId ?? '',
    }),
});

registerIsolationCase({
  subject: binStandingsCoinFlip,
  name: "bin the target's coin flip",
  run: (scope, target) => binStandingsCoinFlip(scope, target.seasonId, target.standingsCoinFlipId),
});

/** One standings row for the target's team, in its division, alone in its table. */
const rowFor = (target: LeagueRecords): StandingsRow => ({
  teamId: target.teamId,
  divisionId: target.divisionId,
  rank: 1,
  seed: 1,
  gamesPlayed: 2,
  wins: 2,
  losses: 0,
  ties: 0,
  pointsFor: 100,
  pointsAgainst: 90,
  pointDifference: 10,
  winPercentage: 1,
  points: null,
  streak: { result: 'won', length: 2 },
  decidedBy: null,
  level: null,
  adjustments: [],
});

registerIsolationCase({
  subject: replaceStandingsRows,
  name: "make the target's season's standings one row for the target's team",
  run: (scope, target) => replaceStandingsRows(scope, target.seasonId, [rowFor(target)]),
});

registerIsolationCase({
  subject: replaceStandingsRows,
  name: "make the target's team level with another, with how they were ordered (0022)",
  run: (scope, target) =>
    replaceStandingsRows(scope, target.seasonId, [
      {
        ...rowFor(target),
        decidedBy: 'head-to-head',
        level: {
          teamIds: [target.teamId, target.teamId.replace(/.$/, '0')],
          steps: [
            {
              tiebreaker: 'head-to-head',
              applied: true,
              teams: [
                {
                  teamId: target.teamId,
                  place: 1,
                  value: null,
                  record: { wins: 1, losses: 0, ties: 0 },
                },
                {
                  teamId: target.teamId.replace(/.$/, '0'),
                  place: 2,
                  value: null,
                  record: { wins: 0, losses: 1, ties: 0 },
                },
              ],
            },
          ],
        },
      },
    ]),
});

registerIsolationCase({
  subject: replaceStandingsRows,
  name: "empty the target's season's standings",
  run: (scope, target) => replaceStandingsRows(scope, target.seasonId, []),
});

const totalsFor = (target: LeagueRecords): PlayerSeasonTotals => ({
  personId: target.personId,
  teamIds: [target.teamId],
  gamesPlayed: 2,
  seconds: { total: 2400, gamesRecorded: 2, average: 1200 },
  stats: { points: { total: 9, gamesRecorded: 2, average: 4.5 } },
});

registerIsolationCase({
  subject: replaceSeasonPlayerTotals,
  name: "make the target's season's totals one row for the target's player",
  run: (scope, target) => replaceSeasonPlayerTotals(scope, target.seasonId, [totalsFor(target)]),
});

registerIsolationCase({
  subject: replaceSeasonPlayerTotals,
  name: "empty the target's season's totals",
  run: (scope, target) => replaceSeasonPlayerTotals(scope, target.seasonId, []),
});

/**
 * The target's ruled forfeit (S-300, fix round 1 of lane 2.286): its final game's two
 * standings adjustments naming the game (0062), fixed ids and times, arranged in its own
 * fence beside every run: a query that forgot its league would find or bin these.
 */
async function ruledForfeitPair(scope: LeagueScope, target: LeagueRecords) {
  const at = new Date(harnessNow);
  const row = (id: string, teamId: string, wins: number, pairedWith: string | null) => ({
    id,
    league_id: scope.leagueId,
    season_id: target.seasonId,
    team_id: teamId,
    wins,
    losses: -wins,
    reason: 'Ruled a forfeit by the league',
    account_id: target.ownerId,
    paired_with: pairedWith,
    ruled_forfeit_game_id: target.gameId,
    created_at: at,
    updated_at: at,
  });
  const first = '7a1e0000-0000-4000-8000-0000000002f9';
  await transactionOf(scope)
    .insertInto('standings_adjustments')
    .values([
      row(first, target.teamId, -1, null),
      row('7a1e0000-0000-4000-8000-0000000002fa', target.opponentId, 1, first),
    ])
    .execute();
}

registerIsolationCase({
  subject: findRuledForfeitAdjustment,
  name: "find whether the target's game had its ruled forfeit's adjustments",
  arrange: ruledForfeitPair,
  run: (scope, target) => findRuledForfeitAdjustment(scope, target.gameId),
});

registerIsolationCase({
  subject: binRuledForfeitAdjustments,
  name: "bin the target's game's ruled forfeit adjustments",
  arrange: ruledForfeitPair,
  run: (scope, target) => binRuledForfeitAdjustments(scope, target.gameId),
});

// Commands ----------------------------------------------------------------------------

registerCommandCase(rebuildStandings, harnessTx, {
  name: "rebuild the target's season's standings and totals",
  input: (target) => ({ seasonId: target.seasonId }),
});

registerCommandCase(markPlayoffRound, harnessTx, {
  name: 'mark the target\'s round "Playoffs" (step 2.302)',
  input: (target) => ({
    seasonId: target.seasonId,
    roundId: target.roundId,
    playoff: true,
    reason: 'Playoffs',
  }),
});

registerCommandCase(addAdjustment, harnessTx, {
  name: "add an adjustment for the target's team",
  input: (target) => ({
    seasonId: target.seasonId,
    teamId: target.teamId,
    wins: 1,
    reason: 'Won by ruling',
  }),
});

registerCommandCase(overturnResult, harnessTx, {
  name: "overturn the result of the target's game",
  input: (target) => ({ seasonId: target.seasonId, gameId: target.gameId, reason: 'Ruling' }),
});

registerCommandCase(awardGame, harnessTx, {
  name: "award the target's team a game not played",
  input: (target) => ({
    seasonId: target.seasonId,
    winnerTeamId: target.teamId,
    loserTeamId: target.opponentId,
    reason: 'Not played: awarded',
  }),
});

// The target's own game with no pair yet: the control run adds the two (the team at home
// won 52-48, ruled against); every other run is refused before it reads a row.
registerCommandCase(keepRuledForfeitAdjustments, harnessTx, {
  name: "set the target's ruled forfeit by two adjustments as a transfer",
  input: (target) => ({
    seasonId: target.seasonId,
    gameId: target.gameId,
    forfeitingTeamId: target.teamId,
    reason: 'Ruled a forfeit by the league',
  }),
});

registerCommandCase(listAdjustments, harnessTx, {
  name: "list the target's season's adjustments",
  input: (target) => ({ seasonId: target.seasonId }),
});

registerCommandCase(removeAdjustment, harnessTx, {
  name: "remove the target's adjustment",
  input: (target) => ({
    seasonId: target.seasonId,
    adjustmentId: target.standingsAdjustmentId,
  }),
});

registerCommandCase(restoreAdjustment, harnessTx, {
  name: "bring the target's adjustment back from the bin",
  input: (target) => ({ adjustmentId: target.binnedAdjustmentId }),
});

registerCommandCase(recordCoinFlip, harnessTx, {
  name: "record a coin flip for the target's teams",
  input: (target) => ({
    seasonId: target.seasonId,
    teamIds: [target.levelTeamIds[1], target.levelTeamIds[0]],
    method: 'by-hand',
  }),
});

registerCommandCase(removeCoinFlip, harnessTx, {
  name: "take off the target's coin flip",
  input: (target) => ({ seasonId: target.seasonId, flipId: target.standingsCoinFlipId }),
});

// Event handlers ----------------------------------------------------------------------

registerHandlerCase(rebuildOnGameFinalized, {
  name: "rebuild after the target's game was decided",
  event: (scope, target) => ({
    type: gameFinalized,
    leagueId: scope.leagueId,
    gameId: target.gameId,
    seasonId: target.seasonId,
  }),
});

registerHandlerCase(rebuildOnGameReopened, {
  name: "rebuild after the target's game was reopened",
  event: (scope, target) => ({
    type: gameReopened,
    leagueId: scope.leagueId,
    gameId: target.gameId,
    seasonId: target.seasonId,
  }),
});

// The page cache's handlers (step 2.26) read no rows: they copy the event's league and
// ids into a `cache.clear` job of the scope's own league. The event names made-up ids, so
// all that could cross is the league, and in the target's own scope the job is the target's.
const madeUpSeasonId = '01900000-0000-7000-8000-00000000e0c1';
const madeUpGameId = '01900000-0000-7000-8000-00000000e0f1';

registerHandlerCase(clearPagesOnGameFinalized, {
  name: 'clear the pages of a decided game',
  group: 'page cache',
  event: (scope) => ({
    type: gameFinalized,
    leagueId: scope.leagueId,
    gameId: madeUpGameId,
    seasonId: madeUpSeasonId,
  }),
});

registerHandlerCase(clearPagesOnGameReopened, {
  name: 'clear the pages of a reopened game',
  group: 'page cache',
  event: (scope) => ({
    type: gameReopened,
    leagueId: scope.leagueId,
    gameId: madeUpGameId,
    seasonId: madeUpSeasonId,
  }),
});

registerHandlerCase(clearLeagueOnStatusChanged, {
  name: "clear the whole league's pages after its status changed",
  event: (scope) => ({ type: leagueStatusChanged, leagueId: scope.leagueId }),
});

registerHandlerCase(clearLeagueOnSettingChanged, {
  name: "clear the whole league's pages after how names show changed",
  event: (scope) => ({
    type: leagueSettingChanged,
    leagueId: scope.leagueId,
    key: 'privacy.publicNames',
  }),
});
