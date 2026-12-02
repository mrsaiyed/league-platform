// Isolation cases of what a transfer of history leaves on a game (step 2.259): the "day not
// recorded" mark (S-216) and a forfeit's old score (S-218). Each reaches only its own league.
import { keepForfeitOldScore, keepRuledForfeit, markDayNotRecorded } from '@srleagues/core';
import { sql } from 'kysely';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import {
  findGameTransferNotes,
  updateGameDayNotRecorded,
  updateGameForfeitOldScore,
  updateGameRuledForfeit,
} from '../queries/index.ts';
import { harnessNow, type LeagueRecords } from './two-leagues.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

/** The target's upcoming game, ruled a forfeit and keeping an old score and the mark. */
async function forfeitWithNotes(scope: LeagueScope, target: LeagueRecords) {
  await transactionOf(scope)
    .updateTable('games')
    .set({
      status: 'forfeit',
      home_score: 20,
      away_score: 0,
      finalized_at: new Date(harnessNow),
      // The format the target's decided game was played under (a decided game has one).
      format: sql`(select g.format from games g where g.league_id = ${scope.leagueId} and g.id = ${target.gameId})`,
      day_not_recorded: true,
      forfeit_old_home_score: 50,
      forfeit_old_away_score: 48,
    })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', target.upcomingGameId)
    .execute();
}

registerIsolationCase({
  subject: findGameTransferNotes,
  name: "read what the transfer left on the target's forfeit",
  arrange: forfeitWithNotes,
  run: (scope, target) => findGameTransferNotes(scope, target.upcomingGameId),
});
registerIsolationCase({
  subject: updateGameDayNotRecorded,
  name: 'mark the target\'s game "day not recorded"',
  arrange: forfeitWithNotes,
  run: (scope, target) => updateGameDayNotRecorded(scope, target.upcomingGameId),
});
registerIsolationCase({
  subject: updateGameForfeitOldScore,
  name: "keep an old score on the target's forfeit",
  arrange: forfeitWithNotes,
  run: (scope, target) =>
    updateGameForfeitOldScore(scope, target.upcomingGameId, { home: 50, away: 48 }),
});

// The transfer-only commands that write them (T-806, T-807).
registerCommandCase(markDayNotRecorded, harnessTx, {
  name: 'mark the target\'s decided game "day not recorded" as a transfer',
  input: (target) => ({ gameId: target.gameId }),
});
registerCommandCase(keepForfeitOldScore, harnessTx, {
  name: "keep an old score on the target's forfeit as a transfer",
  arrange: forfeitWithNotes,
  input: (target) => ({ gameId: target.upcomingGameId, home: 50, away: 48 }),
});

/** The target's upcoming game, played and final (step 2.287): one the old site ruled a forfeit. */
async function finalUncorrected(scope: LeagueScope, target: LeagueRecords) {
  await transactionOf(scope)
    .updateTable('games')
    .set({
      status: 'final',
      home_score: 50,
      away_score: 48,
      finalized_at: new Date(harnessNow),
      format: sql`(select g.format from games g where g.league_id = ${scope.leagueId} and g.id = ${target.gameId})`,
    })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', target.upcomingGameId)
    .execute();
}

registerIsolationCase({
  subject: updateGameRuledForfeit,
  name: "keep the old site's ruling on the target's game counted as played",
  arrange: finalUncorrected,
  run: (scope, target) => updateGameRuledForfeit(scope, target.upcomingGameId, target.teamId),
});
registerCommandCase(keepRuledForfeit, harnessTx, {
  name: "keep the old site's ruling on the target's game as a transfer",
  arrange: finalUncorrected,
  input: (target) => ({ gameId: target.upcomingGameId, forfeitingTeamId: target.teamId }),
});
