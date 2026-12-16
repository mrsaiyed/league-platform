#!/usr/bin/env node
// The two-league test's standing check (step 2.224, data audit finding D-M1, T-65, T-294).
//
// The two-league test (packages/database/src/isolation) is meant to prove that every
// query names its league. This proves the test can: it takes each league filter out of
// a query, one filter at a time, runs that query's own cases (the groups named for the
// functions the file exports), and expects them to FAIL ON THEIR ASSERTION. A filter
// whose removal the cases do not notice is a gap in the test: the check fails and names it.
//
// It never changes a file of the repository: every run works in a temporary copy of
// packages/database (and the migrations) under the system's temp folder, beside links to
// the repository's other packages and node_modules. The copy is removed afterwards, also
// on Ctrl-C or a stop signal; a copy left by a killed run holds nothing tracked.
//
//   node scripts/fence-filter-check.mjs                     every query file and both read stores
//   node scripts/fence-filter-check.mjs purge-binned …      only these files (names without .ts)
//   node scripts/fence-filter-check.mjs list-binned#1 …     only these filters (as --list names them)
//   node scripts/fence-filter-check.mjs --list              the filters it would take out, no runs
//   node scripts/fence-filter-check.mjs --excused           the reviewed excused list
//   node scripts/fence-filter-check.mjs --prints [files]    each excused file's count and
//                                                            prints, to paste after a review
//   --jobs=N                                                 N filters at a time, each in its own copy
//
// Each filter is one test process (about ten seconds), so the whole sweep takes 30 to 45
// minutes: it is not in the gate (T-294). The named gaps run in `npm test`
// (tests/fence-filter-check.test.mjs); the whole sweep is a GitHub job (step 2.224, part 2).
import { spawn } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { filtersIn, fingerprintsOf, unknownComparisons } from './fence-filter-shapes.mjs';
import { verdictOf } from './fence-filter-verdict.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const casesTest = 'packages/database/src/isolation/isolation-cases.test.ts';
const vitest = join(root, 'node_modules', '.bin', 'vitest');
const groupTitle = (subject) => `no case of '${subject}' reaches another league`;

/**
 * Filters the check may leave in, each with its reason. Reviewed: keep it short, and add
 * to it only with the reason a filter's removal cannot reach another league. The check
 * fails if a listed filter is in fact caught (the excuse is stale) or if the list grows
 * past `mostExcused` without that number being changed in the same review.
 * Key: `<file>.ts#<n>`, n counting the file's filters from 1 as `--list` prints them.
 */
const excused = new Map([
  // The purge's teams: #3 picks the binned teams nothing points at, and each of #5 to #7
  // removes only teams (and their rows) of those ids AND names the league again, so with
  // any one of the four taken out the others still keep another league's teams in place.
  ['purge-binned.ts#3', 'its ids feed only #5 to #7, each of which names the league too'],
  ['purge-binned.ts#5', "keyed by the team ids #3's league-filtered read chose"],
  ['purge-binned.ts#6', "keyed by the team ids #3's league-filtered read chose"],
  ['purge-binned.ts#7', "keyed by the team ids #3's league-filtered read chose"],
  // Step 2.114 (T-552): the kept binned people are erased by empty_binned_person, which
  // itself acts only on a binned person of the league set for the transaction.
  ['purge-binned.ts#10', "empty_binned_person erases only in the transaction's own league"],
  // Step 2.132 (the look's L1, T-566; T-581): the export's statements. Each names the
  // league in its where AND in every join (`.on('s.league_id', '=', scope.leagueId)`), and
  // every join follows a composite foreign key that names the league with the key, so
  // another league's row can neither be stored nor reach the file with any one filter out:
  // the where's rows each join only to rows of their own league, which the joins' filters
  // keep to the scope's; a join's row is its base row's league's (the key), which the where
  // keeps. No test can put league B's row where only one of them stops it: the key refuses it.
  ...exportFence('list-export-games.ts', [
    'games_season',
    'games_home_team',
    'games_away_team',
    'games_venue',
    'the where, its inner joins to seasons and teams',
  ]),
  ...exportFence('list-export-rosters.ts', [
    'roster_entries_team',
    'teams_season',
    'roster_entries_person',
    'the where, its inner joins to teams, seasons and people',
  ]),
  ...exportFence('list-export-settings.ts', ['setting_values_program', 'setting_values_season']),
  ...exportFence('list-export-standings.ts', [
    'standings_rows_season',
    'standings_rows_team',
    'standings_rows_division',
    'the where, its inner joins to seasons and teams',
  ]),
  ...exportFence('list-export-statistics.ts', [
    'player_game_stats_game',
    'games_season',
    'player_game_stats_team',
    'player_game_stats_person',
    'the where, its four inner joins (games, seasons, teams, people)',
  ]),
  ...exportFence('list-export-teams.ts', [
    'teams_season',
    'teams_division',
    'the where, its inner join to seasons',
  ]),
  // Step 2.224, part 2: filters that only repeat another filter of the same statement.
  // Every row names its league with the season or game it belongs to (the composite
  // foreign keys teams_season, games_season, rounds_season, game_assignments_game), so
  // with any one of these taken out the statement's other league filter still holds.
  ['games-for-lists.ts#2', "keyed by g.id, the game #4 and #5 hold to the scope's league"],
  ['games-for-lists.ts#3', "keyed by g.id, the game #4 and #5 hold to the scope's league"],
  ['games-for-lists.ts#4', "the join's s.league_id = g.league_id and #5 still hold the game"],
  ['games-for-lists.ts#5', "the join's s.league_id = g.league_id and #4 still hold the season"],
  [
    'games-for-lists.ts#6',
    "keyed by g.id, the game the caller holds to the scope's league; the key (league_id, game_id) to games keeps the assignment in g's league",
  ],
  ['list-earlier-rounds.ts#1', "keyed by g.id, the game #2 and #3 hold to the scope's league"],
  ['list-earlier-rounds.ts#2', "the join's s.league_id = g.league_id and #3 still hold the game"],
  ['list-earlier-rounds.ts#3', "the join's s.league_id = g.league_id and #2 still hold the season"],
  // findPublicSeason (its filter checked in its own file) answers first and the rounds are
  // read only for a season it found; rounds_season ties each round to its season's league.
  [
    'list-public-schedule.ts#1',
    'read only for a season the league-filtered findPublicSeason found',
  ],
  ['list-season-teams.ts#1', "#3 keeps the season to the scope's league; teams_season the rest"],
  ['list-season-teams.ts#2', 'keyed by teams.id and season_id, which #1 and #3 hold'],
  [
    'remove-table-player.ts#1',
    "locks, and reads the review of, the entry find-table-player chose with the league named; #3's delete names it again (step 2.278)",
  ],
  ['remove-table-player.ts#5', 'only narrows which entries keep a person #4 holds to the league'],
  ['list-season-teams.ts#3', "#1 keeps the teams to the scope's league; teams_season the rest"],
  // Step 2.305: the count that places an award given by hand is of one season's awards, and
  // awards_season ties each to its season's league; another league's season is refused by
  // that key at the insert, so the count over it is never used.
  [
    'insert-given-award.ts#1',
    "season_id and awards_season hold the last order to the season's league",
  ],
  // Step 2.224, part 3: one statement whose tables are joined on league_id (`on x.league_id
  // = y.league_id`): with any one table's filter taken out, another table's filter and the
  // join's equality still hold every row to the scope's league.
  ...joinedOnLeague('find-table-player.ts', 3),
  ...joinedOnLeague('is-person-on-roster.ts', 2),
  ...joinedOnLeague('list-decided-game-lines.ts', 2),
  // Step 2.131: a player's lines, their games and seasons, joined on league_id (T-758).
  ...joinedOnLeague('list-player-games.ts', 3),
  ...joinedOnLeague('list-game-roster.ts', 4),
  ...joinedOnLeague('list-teams-of-account.ts', 3),
  // Step 2.71 (T-897): the review's name change is keyed by the person its league-filtered
  // update of the entry returned.
  ['review-table-player.ts#2', "keyed by the person id #1's league-filtered update returned"],
  // Step 2.278, fix 1: the rename runs only when #1's league-filtered update found the entry
  // of that person still waiting for review.
  ['change-table-player.ts#2', "runs only once #1's league-filtered update found the entry"],
  // Step 2.224, part 3: a statement keyed by ids that another league-filtered statement of
  // the same query chose, or one whose write a composite foreign key refuses for another
  // league's row (courts_venue, games_court, games_home_team, games_away_team, games_round,
  // roster_entries_team, seasons_program: each names the league with the key).
  ['delete-rounds.ts#1', "#3 and #4, the writes it feeds, each name the scope's league again"],
  [
    'delete-rounds.ts#2',
    'only locks, in id order, the games #3 then writes with the league named (step 2.278)',
  ],
  ['delete-rounds.ts#3', "keyed by the round ids #1 chose; games_round ties a game's round"],
  ['delete-rounds.ts#4', "keyed by the round ids #1's league-filtered read chose"],
  [
    'bin-published-games.ts#1',
    'only locks, in id order, the games #2 then writes with the league named (step 2.278)',
  ],
  ['lock-team-games.ts#2', "keyed by the game ids #1's league-filtered read chose (step 2.278)"],
  [
    'insert-published-games.ts#4',
    "the round's playoff stage read for a new game (step 2.302); games_stage refuses another season's",
  ],
  ['insert-published-games.ts#5', 'the home team read for its division; games_home_team refuses'],
  ['insert-published-games.ts#6', 'the away team read for its division; games_away_team refuses'],
  ['insert-published-games.ts#7', "a court found at the game's venue; games_court refuses"],
  [
    'insert-published-games.ts#8',
    "the season's highest game number; games_season refuses another league's season",
  ],
  [
    'list-round-games.ts#2',
    "the games of the round #1 found in the league (step 2.302); games_round refuses another league's",
  ],
  [
    'move-games-to-stage.ts#2',
    "the stage #1 made for the league's season (step 2.302); a season of another league has none",
  ],
  [
    'move-games-to-stage.ts#3',
    "games of the season whose stage #2 found (step 2.302); games_stage refuses another league's",
  ],
  ['insert-roster-entry.ts#1', "the sort over the entry's own team; roster_entries_team refuses"],
  [
    'insert-award-type.ts#1',
    "the clash check after the insert: its insert's id is checked first as worked out from the scope's league (T-921), so no other league's row can clash; and the fence hides one",
  ],
  [
    'insert-award.ts#1',
    "the clash check after the insert: its insert's id is checked first as worked out from the scope's league (T-921), so no other league's row can clash; and the fence hides one",
  ],
  [
    'claim-form-answer.ts#1',
    "the read after its insert: the insert writes the scope's league id and is keyed by (league_id, kind, holder), so the row it found taken is the scope's league's; and the fence hides another's (step 2.251)",
  ],
  [
    'insert-sponsor.ts#1',
    "the sort over the sponsor's own season: its insert writes the scope's league id and sponsors_season refuses a season of another league (step 2.283)",
  ],
  [
    'insert-transferred-sponsor.ts#1',
    "the clash check after the insert: its insert's id is checked first as worked out from the scope's league (T-935), so no other league's row can clash; and the fence hides one",
  ],
  ['insert-table-player.ts#1', "the sort over the entry's own team; roster_entries_team refuses"],
  [
    'list-season-awards.ts#2',
    "the roster places of people #1's league-filtered read chose; the teams join names the league and #3 does too",
  ],
  [
    'list-season-awards.ts#3',
    "the roster places of people #1's league-filtered read chose; the teams join names the league and #2 does too",
  ],
  ['list-season-names.ts#3', "courts are kept only for the venues #2's league-filtered read found"],
  ['list-table-teams.ts#2', "a game of #1's teams and season; games_home_team, games_away_team"],
  ['list-venues.ts#2', "courts are kept only for the venues #1's league-filtered read found"],
  ['set-current-season.ts#2', 'the program of the season #1 found; seasons_program the rest'],
  ['set-current-season.ts#3', "keyed by the season id #1's league-filtered read found"],
  [
    'update-published-game.ts#2',
    "a game of the slot's round in the league's season (step 2.302); a stage of another league is refused by games_stage",
  ],
  [
    'update-published-game.ts#3',
    "the regular stage of the league's season (step 2.302); a season of another league has none, and games_stage refuses",
  ],
  ['update-published-game.ts#4', "a court found at the slot's venue; games_court refuses"],
  ['update-season.ts#1', "#3, the write, names the scope's league again (and #2)"],
  ['update-season.ts#2', 'the program of the season #1 found; seasons_program the rest'],
  ['update-season.ts#3', "keyed by the season id #1's league-filtered read found"],
  // Step 2.91, builder 3 (T-588): the inner read only picks the pair's other id; the update
  // that changes rows names the league itself (#1), so another league's row is never touched.
  // The 2.91 fix round (T-588 too): the inner read only finds the pair's other id; the
  // update names the scope's league itself (#1).
  [
    'bin-standings-adjustment.ts#2',
    "its id only feeds the update, which #1 keeps to the scope's league",
  ],
  [
    'restore-standings-adjustment.ts#2',
    "its id only feeds the update, which #1 keeps to the scope's league",
  ],
  // Whole files with no league filter of their own (keyed by the file name alone): the
  // check has nothing to take out, and each says why. A new file with no filter of a
  // known shape and no reason here is a problem of the check, also with --list.
  ...wholeFiles(
    'runs no SQL of its own: it shapes rows other queries read, or names a constraint',
    'access-rows.ts',
    'constraint-of.ts',
    'division-summary.ts',
    'game-summary.ts',
    'league-status-of.ts',
    'person-summary.ts',
    'program-summary.ts',
    'roster-entry-summary.ts',
    'scoring-session-summary.ts',
    'team-summary.ts',
    'venue-summary.ts',
    'sponsor-row.ts',
  ),
  ...wholeFiles(
    'an SQL piece the people queries select, joined to their rows; their filters are checked',
    'minor-by-age-sql.ts',
  ),
  ...wholeFiles(
    "an SQL piece the statistics reads add to their games' where clause: the stage is found by the game's own league (step 2.303); their filters are checked",
    'stage-filter.ts',
  ),
  ...wholeFiles(
    "no query of its own: the public bracket is read by the bracket's and the season teams' queries, whose filters are checked (step 2.304 part b)",
    'list-public-bracket.ts',
  ),
  ...wholeFiles('reads no table: a savepoint around another write', 'in-savepoint.ts'),
  ...wholeFiles(
    "reads no table: a lock keyed by the scope's own league (step 2.132, T-563)",
    'lock-export-build.ts',
  ),
  ...wholeFiles(
    "reads no row: a lock whose key names the scope's league and season",
    'lock-season-standings.ts',
  ),
  ...wholeFiles(
    'an insert writes the league as a value, not a filter, and the fence (with check' +
      ' league_id = current_league_id(), 0005 and on) refuses a row of any other league',
    'insert-activity.ts',
    'insert-club.ts',
    'insert-court.ts',
    'insert-division.ts',
    'insert-email-delivery.ts',
    'insert-game-assignment.ts',
    'insert-game-correction.ts',
    'insert-game-events.ts',
    'insert-invitation.ts',
    'insert-job.ts',
    'insert-old-site-plays.ts',
    'insert-person.ts',
    'insert-role-grant.ts',
    'insert-rounds.ts',
    'insert-scoring-session.ts',
    'insert-season.ts',
    'insert-site-release.ts',
    'leave-form-notice.ts',
    'insert-source-transfer-record.ts',
    'insert-standings-adjustment.ts',
    'insert-standings-coin-flip.ts',
    'insert-team.ts',
    'insert-venue.ts',
    'put-logo.ts',
    'put-sponsor-logo.ts',
    'save-game-state.ts',
  ),
  // Step 2.305: both read only through givenAwards(scope) of given-award-select.ts, whose
  // filter is taken out and caught by its own cases (awards-cases.test-helper.ts).
  ...wholeFiles(
    "reads only through given-award-select.ts's givenAwards(scope), whose filter its own cases catch",
    'find-given-award.ts',
    'list-given-awards.ts',
  ),
  ...wholeFiles(
    'makes a new league and its first rows: no league is set yet to filter by',
    'insert-league.ts',
  ),
  ...wholeFiles(
    'before or beside any league by design, through a narrow database function that' +
      ' answers only for the account or name it is given (record 008)',
    'account-for-sign-in.ts',
    'change-own-email.ts',
    'create-own-profile.ts',
    'email-free-for-own-account.ts',
    'erase-account.ts',
    'find-account-of-sign-in.ts',
    'find-league-by-short-name.ts',
    'list-league-ids-for-nightly.ts',
    'list-my-leagues.ts',
    'list-my-owned-leagues.ts',
    'take-jobs.ts',
  ),
  // Step 2.133 (O-10): the leagues row is fenced by its own id, not a league_id column.
  ...wholeFiles(
    "the scope's own leagues row only, by its id (leagues has no league_id; grants are read" +
      ' by listActiveGrantsOf); the isolation cases catch the id taken out',
    'held-deleted-league.ts',
    'league-is-deleted.ts',
    'mark-league-deleted.ts',
  ),
  // Step 2.133 part 3 (O-7): the owner and the open offer live on the same leagues row.
  ...wholeFiles(
    "the scope's own leagues row only, by its id: its owner and its open offer (leagues has" +
      ' no league_id); the ownership isolation cases catch the id taken out',
    'end-ownership-offer.ts',
    'hand-over-league.ts',
  ),
  // Step 2.133 part 3, fix rounds 1 and 3 (T-713, T-719): the account rows, locked first.
  ...wholeFiles(
    'only calls lock_ownership_accounts (0042), which reads the owner of the league the' +
      ' transaction is set to itself (current_league_id) and locks that account row and the' +
      " transaction's own (accounts has no league_id)",
    'lock-ownership-accounts.ts',
  ),
  // Step 2.137 (T-885): an address's blocks, by its key only (0049). A complaint block is per
  // league, by the transaction's own league read inside the function (current_league_id); a
  // hard bounce blocks it for every league by design (S-251).
  ...wholeFiles(
    'only calls email_address_blocked (0049), which answers the account-wide bounce block' +
      ' (S-251) or the complaint block of the league the transaction is set to itself' +
      ' (current_league_id), for the one key given',
    'email-address-blocked.ts',
  ),
  // Step 2.289 (T-923): the day's count of "Start a league" is about the person, across
  // every league by design: it names no league and answers one number (0052).
  ...wholeFiles(
    'only calls leagues_started_today (0052), which counts the leagues the account the' +
      ' transaction is set to (current_account_id) started itself, in every league by' +
      ' design, and answers one number about that account only',
    'count-leagues-started-today.ts',
  ),
  ...wholeFiles(
    'only calls lift_email_block (0049), which lifts the account-wide bounce block (S-251)' +
      ' or the complaint block of the league the transaction is set to itself' +
      ' (current_league_id), for the one key given',
    'lift-email-block.ts',
  ),
  ...wholeFiles(
    'only calls purge_deleted_league (0039), which reads the league the transaction is set' +
      ' to itself (current_league_id) and names it on every line (T-615)',
    'purge-deleted-league.ts',
  ),
  ...wholeFiles(
    "the signed-in account's own name: only its own 'self' profile and its own account row," +
      ' keyed by the transaction account, no league data (step 2.128, decided by the lead)',
    'read-own-name.ts',
    'rename-own-profile.ts',
  ),
  ...wholeFiles(
    "the scope's league, checked against the transaction's inside public.access_list_names(scope_league) (0045, T-802)",
    'list-access-names.ts',
  ),
  ...wholeFiles(
    'the league is an argument of a database function, whose filter is in its migration',
    'game-has-plays.ts',
    'game-was-decided.ts',
  ),
  ...wholeFiles(
    'reads only through other query files, whose filters are checked there with these cases',
    'games-read-store.ts',
    'list-games-by-ids.ts',
    'list-games-needing-result.ts',
    'standings-read-store.ts',
  ),
]);
// 4 of the purge, 12 repeated filters and 48 files with no filter of their own (2.224,
// part 2); 14 filters of statements joined on league_id and 17 statements keyed by another
// league-filtered statement or held by a composite key (part 3); the coin flip's insert (2.56);
// step 2.128's change-own-email.ts and email-free-for-own-account.ts (approved by the lead,
// 2026-11-25); its read-own-name.ts and rename-own-profile.ts (decided by the lead,
// 2026-11-26); step 2.132's lock-export-build.ts (a lock, no table) and the export's 23
// filters each fenced by the others of its statement and a composite key (T-581; its earlier
// list-export-statistics.ts#1 is among them).
// Step 2.91 added list-league-ids-for-nightly.ts (every league id, nothing else, T-569)
// and restore-standings-adjustment.ts#2 (an inner read the update's own filter fences, T-588);
// its fix round bin-standings-adjustment.ts#2 (the same shape, T-588).
// Step 2.133 added held-deleted-league.ts, mark-league-deleted.ts, purge-deleted-league.ts,
// then league-is-deleted.ts (the same shape, T-626); its part 2 list-my-owned-leagues.ts
// (public.my_owned_leagues, 0041, answers only for current_account_id(), T-693); its part 3
// the five ownership files (O-7).
// Step 2.131 added list-player-games.ts's three (one statement joined on league_id).
// Step 2.274 added put-logo.ts (a lock and an insert; its delete is remove-logo.ts's, checked).
// Step 2.71 added review-table-player.ts#2 (keyed by the person #1 returned, T-897); step
// 2.278 moved it to #3 and added five lock-only statements (T-899): 143 to 148. Its fix 1
// moved the review's jersey lock to lock-entry-jerseys.ts (its cases catch its filter, #2
// again) and excused change-table-player's rename, keyed by its league-filtered entry
// update: 148. Step 2.282 added insert-award-type's and insert-award's clash checks (T-921):
// 150. Step 2.282 fix 2 excused list-season-awards' two roster-place filters (each the
// other's twin through the join): 152. Step 2.289 added count-leagues-started-today.ts (0052,
// T-923): 153. Step 2.283 excused its sponsor inserts: 156. Step 2.251 excused its form answers' upsert and the read after its claim's insert. Step 2.284 added
// insert-old-site-plays.ts (a plain insert; old_site_plays_game refuses another league's
// game, T-936): 157. Step 2.288 added insert-source-transfer-record.ts (a plain insert of
// the scope's own league id, T-941): 158. Step 2.302 excused seven (the playoff stage's reads
// and writes, T-938): 168. Step 2.303 excused one whole file (stage-filter.ts, a piece of the
// statistics reads), and 2.304 part b one more (list-public-bracket.ts, no query of its own):
// 168 after the merge with the transfer lane. Step 2.305 excused insert-given-award.ts#1 (its
// count keyed by a season, awards_season), find-given-award.ts and list-given-awards.ts (read
// only through given-award-select.ts, whose filter is caught): 171 after the merge. Step
// 2.323 added put-sponsor-logo.ts (an insert as put-logo.ts; its delete goes through
// remove-sponsor-logo.ts, whose filter is caught): 172.
// Step 2.353 fix 1 added insert-club.ts (a plain insert of the scope's own league id): 175.
const mostExcused = 175;

/** Whole-file excuses: each file name with the one reason. */
function wholeFiles(reason, ...files) {
  return files.map((file) => [file, reason]);
}

/**
 * An export statement's filters #1 to #n (step 2.132, T-581): each join's league filter, by
 * the composite key that already holds its row to the base row's league, and last the where,
 * by the joins that name the league again.
 */
function exportFence(file, keys) {
  return keys.map((key, i) => [
    `${file}#${i + 1}`,
    !key.includes('_')
      ? `${key} name the league again; each join's composite key ties its row to the base row's`
      : `the where keeps the base row to the league, and ${key} ties this join's row to its league`,
  ]);
}

/** Every filter #1 to #count of one statement whose tables are joined on league_id. */
function joinedOnLeague(file, count) {
  return Array.from({ length: count }, (_, i) => [
    `${file}#${i + 1}`,
    "its tables are joined on league_id, so the statement's other league filters hold it",
  ]);
}

/**
 * Each file with excuses by position, as it was when they were reviewed: its number of
 * filters, and each excused filter's print (its text and the lines around it,
 * fence-filter-shapes.mjs). A filter added, removed or moved in the file changes one or the
 * other, and the check then fails until a person reads the file's excuses again and pastes
 * the new line that `--prints <file>` writes. So an excuse never slides onto another filter.
 */
const reviewedFiles = new Map(
  [
    ['delete-rounds.ts', 4, '#1:e138b693 #2:1fc32e6e #3:0327236f #4:af2d161c'],
    ['bin-published-games.ts', 2, '#1:4fe9f188'],
    ['lock-team-games.ts', 2, '#2:9d7c6560'],
    ['find-table-player.ts', 3, '#1:25235fe9 #2:9f5402e5 #3:c6fdbf4f'],
    ['games-for-lists.ts', 6, '#2:737306aa #3:1636b106 #4:2d94aa12 #5:25c7777a #6:4ea42f7d'],
    ['insert-published-games.ts', 8, '#4:391ac14f #5:c7893d9a #6:57bc3665 #7:06f4d20d #8:1b50c18a'],
    ['list-round-games.ts', 2, '#2:18db62d0'],
    ['move-games-to-stage.ts', 3, '#2:8dccb6a3 #3:edf4eadd'],
    ['insert-award-type.ts', 1, '#1:7e157198'],
    ['insert-award.ts', 1, '#1:181a1de5'],
    ['claim-form-answer.ts', 1, '#1:877f81ae'],
    ['insert-sponsor.ts', 1, '#1:7195bd28'],
    ['insert-transferred-sponsor.ts', 1, '#1:821b705e'],
    ['insert-roster-entry.ts', 1, '#1:d7152751'],
    ['insert-table-player.ts', 1, '#1:1e47bf4f'],
    ['is-person-on-roster.ts', 2, '#1:bd91ec9f #2:075519b6'],
    ['list-decided-game-lines.ts', 2, '#1:089ba6a0 #2:fa9e642d'],
    ['list-earlier-rounds.ts', 3, '#1:c16e2061 #2:101d4ef4 #3:0140c76a'],
    ['list-export-games.ts', 5, '#1:025837c1 #2:3a26941c #3:cb9f519c #4:6d259e1b #5:68888d85'],
    ['list-export-rosters.ts', 4, '#1:fed4c176 #2:c714c8c6 #3:ecd1e994 #4:6a554cd0'],
    ['list-export-settings.ts', 5, '#1:9ada63e6 #2:7459a140'],
    ['list-export-standings.ts', 4, '#1:508c996b #2:626d3da1 #3:bb5f63b7 #4:44f9f437'],
    ['list-export-statistics.ts', 5, '#1:6f8a026e #2:df065df8 #3:f7ac2cae #4:4f462904 #5:b4d3ed98'],
    ['list-export-teams.ts', 3, '#1:b073d3c0 #2:ee0a2301 #3:b49125b2'],
    ['list-game-roster.ts', 4, '#1:6751b205 #2:a9a687c9 #3:f6bbf1b1 #4:eb1ec702'],
    ['list-player-games.ts', 3, '#1:8b0bea21 #2:6b49d834 #3:021c7eee'],
    ['list-public-schedule.ts', 1, '#1:4ccdd30a'],
    ['insert-given-award.ts', 1, '#1:c10a2352'],
    ['bin-standings-adjustment.ts', 2, '#2:59b952f5'],
    ['list-season-awards.ts', 3, '#2:d6ddda34 #3:8c33082d'],
    ['list-season-names.ts', 3, '#3:01b68703'],
    ['list-season-teams.ts', 3, '#1:fd8ed90c #2:2983ac7d #3:97e33dc5'],
    ['list-table-teams.ts', 2, '#2:2983ac7d'],
    ['list-teams-of-account.ts', 3, '#1:5f91450f #2:70d90293 #3:5b693c32'],
    ['list-venues.ts', 2, '#2:d7b516be'],
    ['purge-binned.ts', 10, '#3:06901377 #5:0c9fbde6 #6:81e26238 #7:fe28f835 #10:b0a9594b'],
    ['remove-table-player.ts', 5, '#1:7d2a60f2 #5:6f98646a'],
    ['review-table-player.ts', 2, '#2:4a318b46'],
    ['change-table-player.ts', 2, '#2:18dee5be'],
    ['restore-standings-adjustment.ts', 2, '#2:637e748a'],
    ['set-current-season.ts', 3, '#2:0bed84f4 #3:665c9135'],
    ['update-published-game.ts', 5, '#2:2f6af9cf #3:200fc30c #4:93321121'],
    ['update-season.ts', 3, '#1:bcca7281 #2:0bed84f4 #3:a6718501'],
  ].map(([file, filters, prints]) => [file, { filters, prints }]),
);

/**
 * A `league_id` comparison in a shape the check does not know (not a join equality, not a
 * written value) is a problem unless its line is excused here: `<file>.ts: <the line's
 * text>` with the reason the check need not take it out. Empty: today every comparison is
 * of a known shape.
 */
const unknownExcused = new Map([]);

/** The file's excused positions (n of `file.ts#n`). */
const excusedPositions = (name) =>
  [...excused.keys()]
    .filter((key) => key.startsWith(`${name}#`))
    .map((key) => Number(key.slice(name.length + 1)));

/** The line `--prints` writes for a file, to paste into reviewedFiles once its excuses are read. */
function printsLine(name, text) {
  const filters = filtersIn(text);
  const prints = fingerprintsOf(text, filters);
  const at = excusedPositions(name).sort((x, y) => x - y);
  return `    ['${name}', ${filters.length}, '${at.map((n) => `#${n}:${prints[n - 1] ?? 'none'}`).join(' ')}'],`;
}

/**
 * Why the file's excuses by position may no longer name the filters they were written for:
 * its number of filters, or an excused filter's print, differs from the reviewed one.
 */
function slidExcuses(name, text, filters) {
  const at = excusedPositions(name);
  const reviewed = reviewedFiles.get(name);
  if (at.length === 0 && reviewed === undefined) return [];
  const again = `review this file's excuses again (node scripts/fence-filter-check.mjs --prints ${name.replace(/\.ts$/, '')})`;
  if (reviewed === undefined)
    return [`${name}: excused by position with no reviewed prints: ${again}`];
  const found = [];
  if (reviewed.filters !== filters.length) {
    found.push(
      `${name}: had ${reviewed.filters} filters when its excuses were reviewed, has ${filters.length} now: ${again}`,
    );
  }
  const prints = fingerprintsOf(text, filters);
  const kept = new Map(
    reviewed.prints
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => /^#(\d+):(\w+)$/.exec(p) ?? [p, p, ''])
      .map(([, n, print]) => [Number(n), print]),
  );
  for (const n of at) {
    if (kept.get(n) !== prints[n - 1]) {
      found.push(`${name}#${n}: not the filter it was excused for (its print differs): ${again}`);
    }
  }
  for (const n of kept.keys()) {
    if (!at.includes(n)) found.push(`${name}#${n}: a reviewed print with no excuse: ${again}`);
  }
  return found;
}

/** Each comparison in an unknown shape whose line is not excused, as a problem. */
function unknownShapes(name, text, filters) {
  return unknownComparisons(text, filters)
    .filter(({ text: line }) => !unknownExcused.has(`${name}: ${line}`))
    .map(
      ({ line, text: code }) =>
        `${name}:${line}: a league_id comparison in a shape the check does not know: ${code}` +
        ' (teach the check its shape, or excuse the line with a reason)',
    );
}

function exportedNames(text) {
  return [...text.matchAll(/export (?:async )?(?:function\*? |const )(\w+)/g)].map((m) => m[1]);
}

const allFiles = () => [
  ...readdirSync(join(root, 'packages/database/src/queries'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'index.ts')
    .map((f) => `packages/database/src/queries/${f}`),
  ...['games-read-store.ts', 'standings-read-store.ts'].map(
    (f) => `packages/database/src/stores/${f}`,
  ),
];

/** The files to check, each with the filter numbers asked for (null: all of them). */
function filesToCheck(names) {
  const all = allFiles();
  if (names.length === 0) return all.map((file) => ({ file, only: null }));
  const asked = new Map();
  for (const name of names) {
    const [base, n] = name.replace(/\.ts(?=#|$)/, '').split('#');
    const file = all.find((f) => f.endsWith(`/${base}.ts`));
    if (file === undefined) throw new Error(`no query or read store named ${base}`);
    const only = asked.has(file) ? asked.get(file) : n === undefined ? null : new Set();
    if (only !== null && n !== undefined) only.add(Number(n));
    asked.set(file, n === undefined ? null : only);
  }
  return [...asked].map(([file, only]) => ({ file, only }));
}

/** The read stores whose cases also run a query: each store's file names the query. */
const readStores = new Map(
  [
    ['gamesReadStore', 'games-read-store.ts'],
    ['standingsReadStore', 'standings-read-store.ts'],
  ].map(([store, file]) => [
    store,
    readFileSync(join(root, 'packages/database/src/stores', file), 'utf8'),
  ]),
);

/** A file's own subjects, and each read store that calls one of them. */
function subjectsOf(text) {
  const own = exportedNames(text);
  const stores = [...readStores]
    .filter(([store, body]) => !own.includes(store) && own.some((n) => body.includes(n)))
    .map(([store]) => store);
  return [...own, ...stores];
}

const escaped = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// --- The temporary copies, and their removal whatever ends the run. ---

const copies = new Set();
const children = new Set();

function removeCopies() {
  for (const child of children) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
  for (const dir of copies) rmSync(dir, { recursive: true, force: true });
  copies.clear();
}

for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
]) {
  process.on(signal, () => {
    removeCopies();
    console.error(`\nStopped (${signal}); the temporary copies are removed.`);
    process.exit(code);
  });
}
process.on('exit', removeCopies);

/** A copy the cases can run in: packages/database and the migrations, the rest linked. */
function makeCopy() {
  const dir = mkdtempSync(join(tmpdir(), 'fence-filter-check-'));
  copies.add(dir);
  for (const file of [
    'package.json',
    'vitest.config.ts',
    'vitest.setup.ts',
    'vitest.reporter.ts',
    'tsconfig.base.json',
    'tsconfig.workspaces.json',
  ]) {
    cpSync(join(root, file), join(dir, file));
  }
  mkdirSync(join(dir, 'packages'));
  for (const entry of readdirSync(join(root, 'packages'))) {
    if (entry === 'database') continue;
    symlinkSync(join(root, 'packages', entry), join(dir, 'packages', entry), 'dir');
  }
  cpSync(join(root, 'packages/database'), join(dir, 'packages/database'), {
    recursive: true,
    filter: (source) => !source.split(/[\\/]/).includes('node_modules'),
  });
  cpSync(join(root, 'supabase/migrations'), join(dir, 'supabase/migrations'), {
    recursive: true,
  });
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  return dir;
}

/**
 * Runs the groups of these subjects in a copy. For each subject: 'passed', 'caught' (its
 * group's assertion listed a leak: fence-filter-verdict.mjs), 'missing' (no such group ran) or 'error' (anything
 * else: a file that would not load, a thrown error, a crash or a timeout).
 */
function runGroups(dir, subjects) {
  const pattern = `no case of '(${subjects.map(escaped).join('|')})' reaches`;
  const report = join(dir, 'report.json');
  rmSync(report, { force: true });
  return new Promise((resolve) => {
    const child = spawn(
      vitest,
      ['run', casesTest, '-t', pattern, '--reporter=json', `--outputFile=${report}`],
      { cwd: dir, env: { ...process.env, CI: '1' }, detached: true, stdio: 'pipe' },
    );
    children.add(child);
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (out += chunk));
    const limit = setTimeout(() => process.kill(-child.pid, 'SIGKILL'), 5 * 60 * 1000);
    child.on('close', () => {
      clearTimeout(limit);
      children.delete(child);
      let json;
      try {
        json = JSON.parse(readFileSync(report, 'utf8'));
      } catch {
        json = null;
      }
      const verdicts = new Map(subjects.map((subject) => [subject, 'missing']));
      const why = [];
      for (const file of json?.testResults ?? []) {
        if (file.status === 'failed' && file.assertionResults.every((t) => t.status !== 'failed'))
          why.push(file.message || 'the test file failed outside its tests');
        for (const test of file.assertionResults) {
          const subject = subjects.find((s) => test.title === groupTitle(s));
          if (subject === undefined) {
            if (test.status === 'failed') why.push(`${test.title}: ${test.failureMessages[0]}`);
            continue;
          }
          if (test.status === 'passed') verdicts.set(subject, 'passed');
          else if (test.status !== 'failed') continue;
          else {
            // Caught only when a leak is listed: a case that crashed is not caught.
            const { verdict, reason } = verdictOf(test.failureMessages);
            verdicts.set(subject, verdict);
            if (verdict === 'error') why.push(`${test.title}: ${reason}`);
          }
        }
      }
      if (json === null) why.push(out.trim().split('\n').slice(-5).join('\n'));
      // Anything wrong beside the groups (a file that would not load, a crash) makes
      // every verdict but a pass an error: a failure then proves nothing.
      if (why.length > 0) {
        for (const [subject, verdict] of verdicts) {
          if (verdict !== 'passed') verdicts.set(subject, 'error');
        }
      }
      resolve({ verdicts, why });
    });
  });
}

// --- The check. ---

const args = process.argv.slice(2);
const listOnly = args.includes('--list');
if (args.includes('--excused')) {
  // For tests/fence-filter-check.test.mjs: the reviewed list, one `key<TAB>reason` a line.
  for (const [key, reason] of excused) console.log(`${key}\t${reason}`);
  process.exit(0);
}
const jobs = Math.max(
  1,
  Number(/^--jobs=(\d+)$/.exec(args.find((a) => a.startsWith('--jobs=')) ?? '')?.[1] ?? 1),
);
const asked = filesToCheck(args.filter((a) => !a.startsWith('--')));
if (args.includes('--prints')) {
  // For a person who has read a file's excuses again: the line to paste into reviewedFiles
  // (every file with excuses by position, or only the files named).
  for (const { file } of asked) {
    const name = file.split('/').pop();
    if (args.length > 1 || excusedPositions(name).length > 0) {
      console.log(printsLine(name, readFileSync(join(root, file), 'utf8')));
    }
  }
  process.exit(0);
}

if (excused.size > mostExcused) {
  console.error(
    `The excused list has ${excused.size} entries, more than the reviewed ${mostExcused}.`,
  );
  process.exit(1);
}

const problems = [];
const tasks = [];
const subjectsByFile = new Map();
for (const { file, only } of asked) {
  const original = readFileSync(join(root, file), 'utf8');
  const name = file.split('/').pop();
  const filters = filtersIn(original);
  const fileExcuse = excused.get(name);
  problems.push(...slidExcuses(name, original, filters), ...unknownShapes(name, original, filters));
  if (filters.length === 0) {
    if (fileExcuse !== undefined) console.log(`${name}  excused: ${fileExcuse}`);
    else {
      console.log(`${name}: no league filter of a known shape (not checked)`);
      problems.push(
        `${name}: no league filter of a known shape, and no reason in the excused list`,
      );
    }
    continue;
  }
  if (fileExcuse !== undefined) {
    problems.push(
      `${name}: excused as having no filter, but has ${filters.length}: drop the excuse`,
    );
  }
  const subjects = subjectsOf(original);
  subjectsByFile.set(file, subjects);
  for (const [i, filter] of filters.entries()) {
    if (only !== null && !only.has(i + 1)) continue;
    const key = `${name}#${i + 1}`;
    if (listOnly) console.log(`${key}  ${filter.text}`);
    else tasks.push({ file, key, filter, subjects, original });
  }
  if (only !== null) {
    for (const n of only) {
      if (n < 1 || n > filters.length) problems.push(`${name}#${n}: the file has no such filter`);
    }
  }
}
if (listOnly) {
  for (const problem of problems) console.error(problem);
  process.exit(problems.length === 0 ? 0 : 1);
}

// The cases must pass as written first, or a failure with a filter gone proves nothing:
// one run for all the files' subjects together.
const first = makeCopy();
const asWritten = await runGroups(first, [...new Set([...subjectsByFile.values()].flat())]);
const ready = tasks.filter(({ file, subjects }) => {
  const notPassing = subjects.filter((s) => asWritten.verdicts.get(s) !== 'passed');
  // A subject with no group of its own (a helper the file exports) is fine while
  // another subject of the file has one that passes.
  const passing = subjects.some((s) => asWritten.verdicts.get(s) === 'passed');
  const broken = notPassing.filter((s) => asWritten.verdicts.get(s) !== 'missing');
  if (passing && broken.length === 0) return true;
  const name = file.split('/').pop();
  const message = `${name}: the cases of ${subjects.join(', ')} do not pass as written`;
  if (!problems.includes(message)) {
    console.log(`${name}: its cases do not pass as written (not checked)`);
    problems.push(message, ...asWritten.why);
  }
  return false;
});

let checked = 0;
const pool = [first, ...Array.from({ length: Math.min(jobs, ready.length) - 1 }, makeCopy)];
async function worker(dir) {
  for (let task = ready.shift(); task !== undefined; task = ready.shift()) {
    const { file, key, filter, subjects, original } = task;
    const path = join(dir, file);
    const started = Date.now();
    writeFileSync(
      path,
      original.slice(0, filter.at) + filter.gone + original.slice(filter.at + filter.length),
    );
    const { verdicts, why } = await runGroups(dir, subjects);
    writeFileSync(path, original);
    checked += 1;
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const seen = [...verdicts.values()];
    const verdict = seen.includes('error')
      ? 'error'
      : seen.includes('caught')
        ? 'caught'
        : seen.includes('passed')
          ? 'survived'
          : 'none';
    const excuse = excused.get(key);
    const label =
      verdict === 'caught'
        ? 'caught'
        : verdict === 'error'
          ? 'ERROR'
          : excuse !== undefined
            ? 'excused'
            : verdict === 'none'
              ? 'NO CASES'
              : 'SURVIVED';
    console.log(`${key}  ${label}  (${seconds}s)  ${filter.text}`);
    if (verdict === 'error') problems.push(`${key}: the run went wrong: ${why.join(' | ')}`);
    else if (verdict !== 'caught' && excuse === undefined) {
      problems.push(
        verdict === 'none'
          ? `${key}: no case of ${subjects.join(', ')} ran`
          : `${key}: its cases still pass with "${filter.text}" taken out`,
      );
    }
    if (verdict === 'caught' && excuse !== undefined)
      problems.push(`${key}: excused, but caught: drop the excuse`);
  }
}
await Promise.all(pool.map(worker));
removeCopies();

console.log(`\n${checked} filters taken out, ${problems.length} problems.`);
for (const problem of problems) console.error(problem);
process.exit(problems.length === 0 ? 0 : 1);
