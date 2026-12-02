// The two-league harness's cases for the schedule draft (step 2.20, T-65): every query in
// ../queries for it and every command of the same step. Imported by
// isolation-cases.test-helper.ts. The seeded season has one published revision (1) and a
// draft on it at version 1, so each edit names those as its basis.
import {
  addDraftGame,
  addDraftRound,
  changeDraftRoundDate,
  discardScheduleDraft,
  getScheduleDraft,
  moveDraftGame,
  moveDraftGames,
  previewSchedulePublish,
  publishSchedule,
  putBackDraftGame,
  removeDraftGame,
  removeDraftRound,
  putBackDraftRound,
  renameDraftRound,
  setDraftRecording,
  startScheduleGeneration,
  swapDraftGames,
  type DraftDocument,
} from '@srleagues/core';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import {
  binPublishedGames,
  countPeopleOnTeams,
  deleteScheduleDraft,
  findScheduleDraft,
  findSeasonRules,
  insertPublishedGames,
  insertScheduleDraft,
  insertScheduleRevision,
  latestScheduleRevision,
  listGamesById,
  listTeamsOfSeason,
  loadSchedule,
  updatePublishedGame,
  updateRound,
  updateScheduleDraft,
  insertRounds,
  deleteRounds,
  listGamesInRounds,
} from '../queries/index.ts';
import { harnessTx, registerCommandCase, runAsApp } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import { moveOwnLeagueRowLast, setTargetLeagueApart } from './public-schedule-cases.test-helper.ts';
import type { LeagueRecords } from './two-leagues.test-helper.ts';

// A write needs a season of the scope's own league: a refusal naming the target's ids
// would be a leak. With none in sight (the run whose fence is set to another league) it
// uses an id that is nowhere.
async function ownSeasonId(scope: LeagueScope) {
  const row = await transactionOf(scope)
    .selectFrom('seasons')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .limit(1)
    .executeTakeFirst();
  return row?.id ?? randomUUID();
}

const emptyDocument: DraftDocument = { version: 1, changes: [] };

// Queries -----------------------------------------------------------------------------

registerIsolationCase({
  subject: findScheduleDraft,
  name: "find the target's season's draft",
  run: (scope, target) => findScheduleDraft(scope, target.seasonId),
});

registerIsolationCase({
  subject: latestScheduleRevision,
  name: "read the latest revision of the target's season",
  run: (scope, target) => latestScheduleRevision(scope, target.seasonId),
});

registerIsolationCase({
  subject: loadSchedule,
  name: "load the target's season's published schedule",
  run: (scope, target) => loadSchedule(scope, target.seasonId),
});

// Step 2.224, part 3: the league's own time zone. The target is set to another (its day
// and hour differ from the scope's) and the scope's league row moved after it, so a read
// of the time zone that lost its `where id = scope.leagueId` meets the target's first:
// the scope's own season is then read, or its games written, at the target's hours.
registerIsolationCase({
  subject: loadSchedule,
  name: "load the scope's own season's schedule, its league row moved after the target's",
  arrange: setTargetLeagueApart,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return loadSchedule(scope, await ownSeasonId(scope));
  },
});

/**
 * A game of the scope's own league not yet played, with its date and hour as its own
 * league reads them, so writing the same slot back gives a time the database already holds.
 */
async function ownUpcomingGameInOwnTime(scope: LeagueScope) {
  const { rows } = await sql<{
    id: string;
    season_id: string;
    round_id: string | null;
    venue_id: string | null;
    home_team_id: string;
    away_team_id: string;
    day: string;
    clock: string;
  }>`
    select g.id, g.season_id, g.round_id, g.venue_id, g.home_team_id, g.away_team_id,
      to_char(g.starts_at at time zone l.time_zone, 'YYYY-MM-DD') as day,
      to_char(g.starts_at at time zone l.time_zone, 'HH24:MI') as clock
    from games g join leagues l on l.id = g.league_id
    where g.league_id = ${scope.leagueId} and g.deleted_at is null
      and g.starts_at is not null and g.status not in ('live', 'final', 'forfeit')
    order by g.starts_at, g.id
    limit 1`.execute(transactionOf(scope));
  return rows[0];
}

registerIsolationCase({
  subject: insertPublishedGames,
  name: "create a game in the scope's own season at an hour its league already has a game, its league row moved after the target's",
  arrange: setTargetLeagueApart,
  compareWrites: true,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    const own = await ownUpcomingGameInOwnTime(scope);
    if (own === undefined) return 'no game of its own in sight';
    return insertPublishedGames(scope, own.season_id, [
      {
        id: randomUUID(),
        roundId: own.round_id,
        date: own.day,
        time: own.clock,
        venueId: own.venue_id,
        court: null,
        homeTeamId: own.home_team_id,
        awayTeamId: own.away_team_id,
        captureMode: 'final',
      },
    ]);
  },
});

registerIsolationCase({
  subject: updatePublishedGame,
  name: "move the scope's own upcoming game to the hour it has, its league row moved after the target's",
  arrange: setTargetLeagueApart,
  compareWrites: true,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    const own = await ownUpcomingGameInOwnTime(scope);
    if (own === undefined) return 'no game of its own in sight';
    return updatePublishedGame(scope, own.season_id, own.id, {
      slot: {
        roundId: own.round_id,
        date: own.day,
        time: own.clock,
        venueId: own.venue_id,
        court: null,
      },
    });
  },
});

registerIsolationCase({
  subject: listTeamsOfSeason,
  name: "ask which of the target's teams are the target's season's",
  run: (scope, target) =>
    listTeamsOfSeason(scope, target.seasonId, [target.teamId, target.opponentId]),
});

registerIsolationCase({
  subject: updateScheduleDraft,
  name: "save the target's season's draft",
  run: (scope, target) =>
    updateScheduleDraft(scope, target.seasonId, target.scheduleDraftId, emptyDocument, 1),
});

registerIsolationCase({
  subject: deleteScheduleDraft,
  name: "discard the target's season's draft",
  run: (scope, target) => deleteScheduleDraft(scope, target.seasonId, target.scheduleDraftId, 1),
});

registerIsolationCase({
  subject: insertScheduleDraft,
  name: "start a draft for the target's season, then for the scope's own after discarding its seeded one",
  // Step 2.224 (D-M1): the target's own draft is discarded first, inside its own fence, so
  // an insert that lost its league filter would write a draft into the target's league,
  // not meet the draft already there and do nothing.
  arrange: (scope, target) =>
    transactionOf(scope)
      .deleteFrom('schedule_drafts')
      .where('league_id', '=', scope.leagueId)
      .where('id', '=', target.scheduleDraftId)
      .execute(),
  run: async (scope, target) => {
    // The target's season: it has a draft already, so a run that can reach it is told so,
    // and one that cannot is told there is no such season, naming nothing of it.
    const attempt = await insertScheduleDraft(scope, target.seasonId, emptyDocument, 1);
    const seasonId = await ownSeasonId(scope);
    const own = await transactionOf(scope)
      .selectFrom('schedule_drafts')
      .select('id')
      .where('league_id', '=', scope.leagueId)
      .where('season_id', '=', seasonId)
      .executeTakeFirst();
    if (own !== undefined) await deleteScheduleDraft(scope, seasonId, own.id, 1);
    return { attempt, started: await insertScheduleDraft(scope, seasonId, emptyDocument, 1) };
  },
});

// Commands ----------------------------------------------------------------------------

const basis = (target: LeagueRecords) => ({
  seasonId: target.seasonId,
  basedOnRevision: 1,
  version: 1,
  draftId: target.scheduleDraftId,
});

const newGameId = '01900000-0000-7000-8000-0000000a0001';

registerCommandCase(addDraftGame, harnessTx, {
  name: "add a game to the target's season's draft",
  input: (target) => ({
    ...basis(target),
    gameId: newGameId,
    homeTeamId: target.teamId,
    awayTeamId: target.opponentId,
    roundId: target.roundId,
    date: '2026-12-20',
    time: '20:00',
    venueId: target.venueId,
    court: null,
  }),
});

registerCommandCase(moveDraftGame, harnessTx, {
  name: "move the target's upcoming game in its draft",
  input: (target) => ({
    ...basis(target),
    gameId: target.upcomingGameId,
    roundId: target.roundId,
    date: '2026-12-20',
    time: '18:00',
    venueId: target.venueId,
    court: null,
  }),
});

registerCommandCase(moveDraftGames, harnessTx, {
  // Only a game still to play: a played one refuses the whole move (step 2.237 fix 1).
  name: "move the target's game still to play with the many-games move in its draft",
  input: (target) => ({
    ...basis(target),
    moves: [target.upcomingGameId].map((gameId) => ({
      gameId,
      roundId: target.roundId,
      date: '2026-12-20',
      time: '18:00',
      venueId: target.venueId,
      court: null,
    })),
  }),
});

registerCommandCase(swapDraftGames, harnessTx, {
  name: "swap the target's two games in its draft",
  input: (target) => ({
    ...basis(target),
    gameId: target.gameId,
    otherGameId: target.upcomingGameId,
  }),
});

registerCommandCase(removeDraftGame, harnessTx, {
  name: "remove the target's upcoming game in its draft",
  input: (target) => ({ ...basis(target), gameId: target.upcomingGameId }),
});

// The seeded draft removes nothing, so the case first removes the upcoming game in it (a
// run in another league finds no such draft and changes nothing), then puts it back.
registerIsolationCase({
  subject: putBackDraftGame,
  name: "put the target's upcoming game back in its draft",
  run: async (scope, target) => {
    const removal: DraftDocument = {
      version: 1,
      changes: [{ kind: 'remove-game', gameId: target.upcomingGameId }],
    };
    await updateScheduleDraft(scope, target.seasonId, target.scheduleDraftId, removal, 1);
    return runAsApp(putBackDraftGame, harnessTx, scope, {
      ...basis(target),
      version: 2,
      gameId: target.upcomingGameId,
    });
  },
});

registerCommandCase(renameDraftRound, harnessTx, {
  name: "rename the target's round in its draft",
  input: (target) => ({ ...basis(target), roundId: target.roundId, label: 'Opening night' }),
});

registerCommandCase(changeDraftRoundDate, harnessTx, {
  name: "change the target's round's date in its draft",
  input: (target) => ({ ...basis(target), roundId: target.roundId, date: '2026-12-07' }),
});

// Step 2.160: a round added to the draft, and the target's empty round removed from it.
registerCommandCase(addDraftRound, harnessTx, {
  name: "add a round to the target's season's draft",
  input: (target) => ({
    ...basis(target),
    roundId: '01900000-0000-7000-8000-0000000b0160',
    label: 'Week 9',
    date: '2026-12-27',
  }),
});

// Step 2.74: generating the target's season's schedule, with its teams, into its draft.
registerCommandCase(startScheduleGeneration, harnessTx, {
  name: "start generating the target's season's schedule into its draft",
  input: (target) => ({
    ...basis(target),
    generationId: '01900000-0000-7000-8000-0000000b0274',
    inputs: {
      teamIds: [target.teamId, target.opponentId],
      howMuch: { kind: 'times-each-pair' as const, times: 1 },
      rules: {
        noTeamTwiceInOneDay: true,
        spreadEarlyAndLateSlots: true,
        balanceHomeAndAway: true,
        avoidSameMatchupTwoWeeksRunning: true,
        keepGamesWithinDivision: false,
      },
      firstDate: '2027-01-03',
      lastDate: '2027-03-28',
      playingDays: [0],
      times: ['18:00', '19:00'],
      courts: [],
      skipDates: [],
      unavailableDates: [],
      arrangement: 0,
      lockedGameIds: [],
    },
  }),
});

registerCommandCase(removeDraftRound, harnessTx, {
  name: "remove the target's empty round from its draft",
  input: (target) => ({ ...basis(target), roundId: target.emptyRoundId }),
});

// Step 2.183: as for a game, the case first removes the target's empty round in the seeded
// draft (a run in another league finds no such draft and changes nothing), then puts it back.
registerIsolationCase({
  subject: putBackDraftRound,
  name: "put the target's empty round back in its draft",
  run: async (scope, target) => {
    const removal: DraftDocument = {
      version: 1,
      changes: [{ kind: 'remove-round', roundId: target.emptyRoundId }],
    };
    await updateScheduleDraft(scope, target.seasonId, target.scheduleDraftId, removal, 1);
    return runAsApp(putBackDraftRound, harnessTx, scope, {
      ...basis(target),
      version: 2,
      roundId: target.emptyRoundId,
    });
  },
});

registerCommandCase(setDraftRecording, harnessTx, {
  name: "set how the target's upcoming game is recorded in its draft",
  input: (target) => ({ ...basis(target), gameId: target.upcomingGameId, recording: 'live' }),
});

registerCommandCase(discardScheduleDraft, harnessTx, {
  name: "discard the target's season's draft",
  input: (target) => ({
    seasonId: target.seasonId,
    draftId: target.scheduleDraftId,
    version: 1,
  }),
});

registerCommandCase(getScheduleDraft, harnessTx, {
  name: "read the target's season's draft",
  input: (target) => ({ seasonId: target.seasonId }),
});

// Publishing (step 2.21) -----------------------------------------------------------------

registerIsolationCase({
  subject: findSeasonRules,
  name: "read the target's season's rules",
  run: (scope, target) => findSeasonRules(scope, target.seasonId),
});

registerIsolationCase({
  subject: listGamesById,
  name: "look up the target's two games",
  run: (scope, target) =>
    listGamesById(scope, target.seasonId, [target.gameId, target.upcomingGameId]),
});

registerIsolationCase({
  subject: countPeopleOnTeams,
  name: "count the people on the target's teams",
  run: (scope, target) =>
    countPeopleOnTeams(scope, target.seasonId, [target.teamId, target.opponentId]),
});

registerIsolationCase({
  subject: insertPublishedGames,
  name: "create a game between the target's teams in its season",
  run: (scope, target) =>
    insertPublishedGames(scope, target.seasonId, [
      {
        id: randomUUID(),
        roundId: target.roundId,
        date: '2026-12-20',
        time: '20:00',
        venueId: target.venueId,
        court: null,
        homeTeamId: target.teamId,
        awayTeamId: target.opponentId,
        captureMode: 'final',
      },
    ]),
});

registerIsolationCase({
  subject: updatePublishedGame,
  name: "move the target's upcoming game",
  run: (scope, target) =>
    updatePublishedGame(scope, target.seasonId, target.upcomingGameId, {
      slot: {
        roundId: target.roundId,
        date: '2026-12-21',
        time: '19:00',
        venueId: target.venueId,
        court: null,
      },
      captureMode: 'live',
    }),
});

registerIsolationCase({
  subject: binPublishedGames,
  name: "bin the target's upcoming game",
  run: (scope, target) => binPublishedGames(scope, target.seasonId, [target.upcomingGameId]),
});

registerIsolationCase({
  subject: updateRound,
  name: "rename the target's round",
  run: (scope, target) =>
    updateRound(scope, target.seasonId, target.roundId, { label: 'Opening night' }),
});

registerIsolationCase({
  subject: insertRounds,
  name: "add a round to the target's season",
  run: (scope, target) =>
    insertRounds(scope, target.seasonId, [
      { id: randomUUID(), number: 9, label: 'Week 9', date: '2026-12-27' },
    ]),
});

registerIsolationCase({
  subject: deleteRounds,
  name: "remove the target's empty round and its round with games",
  run: (scope, target) =>
    deleteRounds(scope, target.seasonId, [target.emptyRoundId, target.roundId]),
});

registerIsolationCase({
  subject: deleteRounds,
  name: "remove the target's round whose only game is in the bin, which loses its round",
  // The seed's third round holds only a game in the bin (S-60, step 2.181): the control run
  // removes the round and clears that game's round; any other run must change neither.
  run: (scope, target) => deleteRounds(scope, target.seasonId, [target.binnedRoundId]),
});

registerIsolationCase({
  subject: listGamesInRounds,
  name: "list the games in the target's round",
  run: (scope, target) => listGamesInRounds(scope, target.seasonId, [target.roundId]),
});

registerIsolationCase({
  subject: insertScheduleRevision,
  name: "write the target's season's second revision",
  run: (scope, target) =>
    insertScheduleRevision(scope, target.seasonId, {
      number: 2,
      publishedByAccountId: null,
      summary: { version: 1 },
    }),
});

registerCommandCase(previewSchedulePublish, harnessTx, {
  name: "preview publishing the target's season's draft",
  input: (target) => ({ seasonId: target.seasonId }),
});

// The seeded draft changes nothing, so the case first puts one move into it (a run in
// another league finds no such draft and changes nothing), then publishes it.
registerIsolationCase({
  subject: publishSchedule,
  name: "publish the target's season's draft holding a move of its upcoming game",
  run: async (scope, target) => {
    const move: DraftDocument = {
      version: 1,
      changes: [
        {
          kind: 'move-game',
          gameId: target.upcomingGameId,
          to: {
            roundId: target.roundId,
            date: '2026-12-20',
            time: '18:00',
            venueId: target.venueId,
            court: null,
          },
        },
      ],
    };
    await updateScheduleDraft(scope, target.seasonId, target.scheduleDraftId, move, 1);
    return runAsApp(publishSchedule, harnessTx, scope, {
      seasonId: target.seasonId,
      basedOnRevision: 1,
      draftId: target.scheduleDraftId,
      version: 2,
    });
  },
});
