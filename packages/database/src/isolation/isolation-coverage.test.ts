// Automatic pickup (T-65): a new query or command cannot skip the two-league
// harness. Every function the package exports (index.ts), and every function
// exported anywhere under the scanned folders (this package's queries and stores),
// has a registered case or is listed below with the reason it reaches no league
// data. Adding to that list is a review. Every command exported anywhere in core
// (a function carrying `commandName`) must have a case and be in core's registry,
// which the apps use.
import path from 'node:path';
import { ownershipOfRow } from '../queries/lock-league-ownership.ts';
import { fileURLToPath } from 'node:url';
import { callerOnlyCommands, commands, eventHandlers } from '@srleagues/core';
import { beforeAll, describe, expect, it } from 'vitest';
import * as databasePackage from '../../index.ts';
import { reviewedDefiners } from '../db/reviewed-definers.ts';
import { freshSchema } from '../schema/schema.test-helper.ts';
import {
  grantFromRow,
  invitationFromRow,
  invitationStatus,
  scopeColumns,
} from '../queries/access-rows.ts';
import { constraintOf } from '../queries/constraint-of.ts';
import { inSavepoint } from '../queries/in-savepoint.ts';
import { currentLeague } from '../queries/find-current-league.ts';
import { leagueStatusOf } from '../queries/league-status-of.ts';
import {
  isMinorSql,
  minorOfRecordedAndWalkUp,
  tickedButGrownSql,
  walkUpOfUnknownAgeSql,
} from '../queries/minor-by-age-sql.ts';
import { divisionSummary } from '../queries/division-summary.ts';
import { pointOf } from '../queries/list-team-places.ts';
import { gameSummary } from '../queries/game-summary.ts';
import { gameInList, gamesForLists, inReachOf } from '../queries/games-for-lists.ts';
import { statCounts } from '../queries/list-decided-game-lines.ts';
import { stageFilter } from '../queries/stage-filter.ts';
import { personSummary, personSummaryWithSensitive } from '../queries/person-summary.ts';
import { rosterEntrySummary } from '../queries/roster-entry-summary.ts';
import { scoringSessionSummary } from '../queries/scoring-session-summary.ts';
import { sponsorOf } from '../queries/sponsor-row.ts';
import { teamSummary } from '../queries/team-summary.ts';
import { programSummary } from '../queries/program-summary.ts';
import { courtSummary, venueSummary } from '../queries/venue-summary.ts';
import './isolation-cases.test-helper.ts';
import {
  exportedFunctions,
  scanModules,
  uncoveredFunctions,
  type ExportedFunction,
  type ScannedModules,
} from './isolation-coverage.test-helper.ts';
import { registeredIsolationCases } from './isolation-registry.test-helper.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** Paths from packages/database. */
const scanned = ['index.ts', 'src/queries', 'src/stores'];
/** All of core, searched for commands and event handlers. */
const coreScanned = ['../core/index.ts', '../core/src'];

/** Exported functions that read or write no league data, and why. */
const reachNoLeagueData = new Map<unknown, string>([
  [
    databasePackage.emailAddressKey,
    "an address's key (0049, T-864): trims, lower-cases A to Z and hashes the text given; runs no SQL",
  ],
  [programSummary, 'turns a row already read into the returned shape; runs no SQL'],
  [gameSummary, 'turns a row already read into the returned shape; runs no SQL'],
  [gameInList, 'turns a row already read into the returned shape; runs no SQL'],
  [
    gamesForLists,
    "builds the scope's fenced select that the list queries (own cases) narrow and run; runs no SQL itself",
  ],
  [
    inReachOf,
    "builds a condition, its assignments fenced to the scope's league, that the list queries (own cases) run; runs no SQL itself",
  ],
  [statCounts, 'turns a stats document already read into counts; runs no SQL'],
  [personSummary, 'turns a row already read into the returned shape; runs no SQL'],
  [personSummaryWithSensitive, 'turns a row already read into the returned shape; runs no SQL'],
  [divisionSummary, 'turns a row already read into the returned shape; runs no SQL'],
  [venueSummary, 'turns a row already read into the returned shape; runs no SQL'],
  [courtSummary, 'turns a row already read into the returned shape; runs no SQL'],
  [teamSummary, 'turns a row already read into the returned shape; runs no SQL'],
  [pointOf, 'turns two columns already read into a point, or none; runs no SQL'],
  [
    databasePackage.noPlaceFinder.find,
    "the seeds' place finder (step 2.353): finds nothing and runs no SQL",
  ],
  // Step 2.128: the account's own name. Both run in a transaction opened for an account,
  // on its personal tables only (profiles, profile_access, accounts), each fenced to that
  // account (0005); tested in read-own-name.test.ts.
  [
    databasePackage.readOwnName,
    "the own name of the account set: its own profile's first and last name, no league's data",
  ],
  [
    databasePackage.renameOwnProfile,
    "renames the own profile of the account set and its display name: that account's personal rows only",
  ],
  [
    databasePackage.seedLeaguesInto,
    'development-only bootstrap: takes a PGlite, not a scope; runs the scoped commands (own cases) per league and writes accounts and role grants directly',
  ],
  [
    databasePackage.seedAllLeaguesInto,
    'development-only bootstrap (`npm run seed`): takes a PGlite, not a scope; seedLeaguesInto, then per league the scoped commands (own cases), the fixture import, the rounds and the tracker transfer, each in its league; like seedLeaguesInto, the demo-shaped league also writes its accounts directly and its role grants through the access store, without a command',
  ],
  [rosterEntrySummary, 'turns a row already read into the returned shape; runs no SQL'],
  [databasePackage.binStore, 'binds the bin queries (own cases) to a scope'],
  [databasePackage.nameSearchStore, 'binds the search box query (own case) to a scope'],
  [databasePackage.teamsStore, 'binds the team queries, each with its own cases, to a scope'],
  [
    databasePackage.teamPlacesStore,
    'binds the team and school place queries (own cases, team-places-cases) to a scope',
  ],
  [
    databasePackage.divisionsStore,
    'binds the division queries, each with its own cases, to a scope',
  ],
  [databasePackage.gamesStore, 'binds the game queries (own cases) to a scope'],
  [
    databasePackage.scoringSessionsStore,
    'binds the scoring session queries (own cases) to a scope',
  ],
  [databasePackage.liveGamesStore, 'binds the live game queries (own cases) to a scope'],
  [
    inSavepoint,
    "wraps a write (own cases) in a savepoint of the scope's own transaction; reads and writes no rows itself",
  ],
  [scoringSessionSummary, 'turns a row already read into the returned shape; runs no SQL'],
  [databasePackage.standingsStore, 'binds the standings queries (own cases) to a scope'],
  [
    databasePackage.lockExportBuild,
    "takes the export lock keyed by the scope's own league (T-563); reads and writes no rows",
  ],
  [
    databasePackage.lockSeasonStandings,
    "takes a lock keyed by the scope's own league and a season id; reads and writes no rows",
  ],
  [databasePackage.peopleStore, 'binds the people queries (own cases) to a scope'],
  [databasePackage.importsStore, 'binds the import queries (own cases) to a scope'],
  [
    databasePackage.peopleImportStore,
    'binds the undo query of a people import (own cases) to a scope',
  ],
  [databasePackage.exportsStore, 'binds the export queries (own cases) to a scope'],
  [databasePackage.schedulingStore, 'binds the venue and court queries (own cases) to a scope'],
  [currentLeague, 'turns a row already read into the returned shape; runs no SQL'],
  [
    stageFilter,
    "builds a condition on a game's stage for its caller's query, which is fenced and has its own case (step 2.303); runs no SQL",
  ],
  [leagueStatusOf, "checks a state already read against core's list; runs no SQL"],
  [constraintOf, 'reads the code and constraint name off an error already thrown; runs no SQL'],
  [
    databasePackage.isSignInLinkConflict,
    "tells accountForSignIn's link refusal from an error already thrown; runs no SQL",
  ],
  [
    databasePackage.isSignInAccountDeleted,
    "tells accountForSignIn's refusal of an erased account's sign-in user from an error already thrown; runs no SQL",
  ],
  [
    databasePackage.isSignInRefusal,
    "tells accountForSignIn's refusals from faults, by an error already thrown; runs no SQL",
  ],
  [databasePackage.withTransaction, 'opens the fenced transaction every case runs in'],
  // It opens its own transaction, which no case can do inside a harness run; its
  // mapping of a context to the fences is tested beside it.
  [databasePackage.commandTransaction, "opens a command's fenced transaction (withTransaction)"],
  [databasePackage.leaguesStore, 'binds the leagues queries, each with its own cases, to a scope'],
  [databasePackage.accessStore, 'binds the access queries, each with its own cases, to a scope'],
  [
    databasePackage.ownAccountStore,
    "core's OwnAccountStore (step 2.133 part 2): opens a transaction set to one account and no league and calls listMyOwnedLeagues and eraseAccount, each reviewed below; tested in own-account-store.test.ts",
  ],
  [databasePackage.ownershipStore, 'binds the ownership offer queries (own cases) to a scope'],
  [databasePackage.activityLogStore, 'binds the activity log queries (own cases) to a scope'],
  [grantFromRow, 'turns a row already read into the returned shape; runs no SQL'],
  [ownershipOfRow, 'turns a league row already read into the owner and offer; runs no SQL'],
  [databasePackage.isDeadlock, "reads a thrown fault's code (T-720); runs no SQL"],
  [
    databasePackage.onceMoreOnDeadlock,
    'runs the function it is given, once more on a deadlock (T-720); runs no SQL of its own',
  ],
  [
    databasePackage.lockOwnershipAccounts,
    "locks the scope's own account row and its own league's owner's, rows of no league, through 0042's lock_ownership_accounts, which reads only the transaction's league (T-713, T-719)",
  ],
  [invitationFromRow, 'turns a row already read into the returned shape; runs no SQL'],
  [invitationStatus, 'builds a column expression for the queries that use it; runs no SQL'],
  [
    isMinorSql,
    "builds R-28's column expression for the queries that use it (own cases); runs no SQL",
  ],
  [
    tickedButGrownSql,
    "builds the finder's column expression for list-people.ts (own cases); runs no SQL",
  ],
  [
    walkUpOfUnknownAgeSql,
    "builds S-136's walk-up expression for the queries that use it (own cases); runs no SQL",
  ],
  [
    minorOfRecordedAndWalkUp,
    "puts R-28's answer together from two columns already read (own cases); runs no SQL",
  ],
  [scopeColumns, 'turns a scope into its two column values; runs no SQL'],
  [databasePackage.jobsStore, 'binds insertJob, which has its own case, to a scope'],
  // The worker's one look across leagues, by design (record 012), so no league case
  // can hold it: it runs in a transaction with no league and no account set, through
  // the owner-run take_jobs, and returns ids only. Its type (NoLeagueScope) refuses
  // a league scope at compile time, and take_jobs refuses at run time any
  // transaction with a league or account set: a check in the database, not proof
  // that only the worker calls it (both apps act as app_user; a worker role of its
  // own is the later hardening). Tested in schema/jobs.test.ts and take-jobs.test.ts.
  [databasePackage.takeJobs, 'the worker taking due jobs of every league (record 012)'],
  [databasePackage.tableQueue, 'opens its own transactions: takeJobs, then settleJob per job'],
  [databasePackage.pgBossQueue, 'opens its own transactions: takeJobs, then settleJob per job'],
  [databasePackage.createPgBoss, "makes pg-boss for its own schema; reads no league's rows"],
  [databasePackage.createDatabase, 'opens connections; reads no rows'],
  [databasePackage.checkLoginRole, "reads the login role's facts from pg_roles only"],
  [
    databasePackage.checkWorkerLoginRole,
    "checkLoginRole for the worker's login (T-490): the same facts from the catalog only; reads no league's rows",
  ],
  [
    databasePackage.databaseAnswers,
    'the health check: `select 1` in a transaction with no league and no account set; reads no table',
  ],
  [
    databasePackage.workerHealthFigures,
    'the health answer (step 2.209 part 2): public.worker_health_figures() as app_user with no league and no account set; an owner-run function that reads the waiting jobs of every league in public.jobs and returns only counts and ages (and the last beat), never a job’s id, type, league or person',
  ],
  [
    databasePackage.recordWorkerBeat,
    'the worker’s beat (step 2.209 part 2): public.record_worker_beat(count, age) as the worker’s own login (queue_owner), no league and no account set; moves one row outside public, no league table',
  ],
  [
    databasePackage.checkMigrationLevel,
    'the start-up comparison (step 2.211): the shipped migrations folder, then public.newest_migration() as app_user with no league and no account set, one integer; reads no league table',
  ],
  [
    databasePackage.migrationLevelRefusal,
    'builds the start-up sentence from a level already read; touches no database',
  ],
  [
    databasePackage.madeUpShippedFolder,
    'tests only: copies the migrations folder to a temporary one, a file more or fewer; touches no database',
  ],
  [
    databasePackage.newestShippedMigration,
    'reads the shipped migrations folder only; touches no database',
  ],
  [
    databasePackage.checkQueueSchema,
    "reads whether pg-boss's schema exists and the login may make tables in it, from the catalog only",
  ],
  [
    databasePackage.checkSignInStoreLogin,
    'reads whether the login is a member of sign_in_store from pg_roles, then opens one empty sign-in store transaction (record 052); no league rows',
  ],
  [
    databasePackage.madeUpDatabase,
    'development-only: a new in-memory database built as its owner (migrations, seedLeaguesInto), then used as a member of app_user; takes nothing and reads no league for anyone',
  ],
  [
    databasePackage.serveMadeUpDatabase,
    'tests only: madeUpDatabase served as a PostgreSQL server on 127.0.0.1 (record 082); takes nothing and reads no league for anyone',
  ],
  [
    databasePackage.keepEmail,
    'the test copy’s kept emails (step 2.204, record 098): a platform table outside public, no league; it only runs public.keep_email, which adds a row and returns nothing (schema/kept-emails.test.ts)',
  ],
  [
    databasePackage.keepFailureOf,
    'tells keepEmail’s refusals from faults, by an error already thrown; runs no SQL',
  ],
  [
    databasePackage.newestKeptEmail,
    'the test copy’s kept emails (step 2.204, record 098): a platform table, no league; read as the tables’ owner by scripts/read-kept-emails.mjs only, which the app’s role cannot run (no grant on kept_emails)',
  ],
  [
    databasePackage.createDatabaseSignInStore,
    'the sign-in store (record 052): runs as sign_in_store, which reaches only schema sign_in and no league table (schema/app-role.test.ts)',
  ],
  [
    databasePackage.tidySignInStore,
    'sessions.tidy (step 2.91, T-572): runs as sign_in_store, which reaches only schema sign_in and no league table; removes what can never be used again (nightly-bin-commands.test.ts, sign-in tidy case)',
  ],
  [
    databasePackage.claimSignInRemovals,
    'the sign-in removals queue (step 2.133 part 2, T-695, 0041): no league table; sign_in.users_to_remove holds a sign-in user id only, reached through the owner-run claim_sign_in_removals with no league and no account set, by the worker alone (sign-in-removals.test.ts)',
  ],
  [
    databasePackage.signInRemovalsWaiting,
    'the sign-in removals queue (step 2.133 part 2, T-702, 0041): no league table; a count of sign_in.users_to_remove through the owner-run sign_in_removals_waiting, by the worker alone (sign-in-removals.test.ts)',
  ],
  [
    databasePackage.settleSignInRemoval,
    'the sign-in removals queue (step 2.133 part 2, T-695, 0041): no league table; settles one removal by its id through the owner-run settle_sign_in_removal, by the worker alone (sign-in-removals.test.ts)',
  ],
  [databasePackage.applyMigrations, 'the migration runner (T-48): schema, as the owner'],
  [databasePackage.runMigrations, 'the migration runner (T-48): schema, as the owner'],
  [databasePackage.loadMigrations, 'reads migration files from disk'],
  [databasePackage.migrationChecksum, 'hashes migration text'],
  [databasePackage.normalizeMigrationText, 'normalises migration text'],
  [databasePackage.pgliteDriver, "the migration runner's PGlite connection"],
  [databasePackage.connectPostgresDriver, "the migration runner's PostgreSQL connection"],
  [
    databasePackage.readTrackerBackup,
    'reads a copy of a tracker backup folder on disk with its own embedded database; no league, no platform tables (step 2.57)',
  ],
  [databasePackage.TrackerBackupError, 'the reader error class; runs nothing'],
  [
    databasePackage.SeedPartlyLoaded,
    "the seed's error class for a partly loaded league; runs nothing",
  ],
  [
    databasePackage.simulateLeagueInto,
    'development-only (`npm run simulate`, and a local start with LOCAL_SIMULATED_LEAGUE): takes a PGlite, not a scope; makes its one made-up league with createLeague and from then on calls only the scoped commands (own cases) as that league’s owner; like seedLeaguesInto it writes its made-up accounts directly',
  ],
  [
    databasePackage.rebuildSimulatedStandings,
    'development-only, for the simulator’s tests: runs the standings rebuild (own case) as the simulated league’s owner, in that league',
  ],
  [
    databasePackage.checkSimulatedLeague,
    'development-only: reads the one simulated league’s numbers (the scoped queries and stores, own cases, and that league’s stored rows, every statement fenced by its league id) to compare them with the plan; changes nothing',
  ],
  [
    databasePackage.simulationReportLines,
    'turns the checks’ results into lines of text; runs no SQL',
  ],
  [
    databasePackage.expectedTables,
    'works a simulated league’s expected tables out from its plan alone; runs no SQL',
  ],
  [
    databasePackage.expectedGame,
    'works one game’s expected state and score out from the plan alone; runs no SQL',
  ],
  [
    databasePackage.expectedBoxScore,
    'works a tracked game’s expected box score out from the plan’s plays; runs no SQL',
  ],
  [
    databasePackage.expectedPlayerTotals,
    'adds up players’ expected totals from the plan’s plays; runs no SQL',
  ],
  [
    databasePackage.planSimulation,
    'makes the seeded plan of a simulated league; pure, runs no SQL',
  ],
  [databasePackage.simulationOptionsFrom, 'reads the simulate command’s options; runs no SQL'],
  [
    databasePackage.planAssociation,
    'makes the seeded plans of a simulated association’s leagues; pure, runs no SQL',
  ],
  [
    databasePackage.associationOptionsFrom,
    'reads a simulated association’s size in words; runs no SQL',
  ],
  [
    databasePackage.associationProblem,
    'says what is wrong with a simulated association’s size; runs no SQL',
  ],
  [
    databasePackage.simulateAssociationInto,
    'development tool (step 2.294): takes a PGlite, not a scope; plays each made-up league through simulateLeagueInto, whose own league it reaches through the product’s commands and stores, its further program written by the league’s own id',
  ],
  [
    databasePackage.simulationProblem,
    'says what is wrong with a simulation’s options; runs no SQL',
  ],
  [
    databasePackage.transferTrackerGames,
    'development tool (step 2.58): takes a PGlite, not a scope; finds one league, season and account by name, then reaches that one league only through stores fenced to it (each transaction sets its league) and its commands (own cases)',
  ],
  [
    databasePackage.transferSourceExport,
    "staff tool (step 2.79): takes a PGlite and one league's short name, not a scope; reaches that one draft league only through its own commands (own cases), each in a transaction set to that league, rechecking it is unpublished inside each; refuses a league holding rows it did not make; then gives each season it made the league's starting rules and opens it through the same commands (step 2.268); tested two leagues at once in transfers/source-transfer.test.ts",
  ],
  [
    databasePackage.transferIntoDraftLeague,
    "development-only (step 2.260, LOCAL_SOURCE_EXPORT, read only in local work and tests and only with LOCAL_DATA=made-up-database): takes a PGlite, not a scope, so the harness cannot run it; makes its own draft league with makeLeague, runs transferSourceExport into it, which leaves its seasons ready to show (step 2.268); it sends no SQL of its own; tested beside the seed leagues in seed/transfer-into-draft-league.test.ts, which wants every other league's rows unchanged",
  ],
  [
    databasePackage.transferSourceExportInFolder,
    'opens a PGlite folder on disk (never an address) and runs transferSourceExport on it',
  ],
  [
    databasePackage.pointOfMiles,
    "pure arithmetic (step 2.361): turns the design's made-up miles from a centre into a point; takes no database, scope or league",
  ],
  [
    databasePackage.townOf,
    'pure text (step 2.361): the made-up town a demo school is given; takes no database, scope or league',
  ],
  [
    databasePackage.countPlacedSchools,
    "development-only seed check (step 2.361): takes a PGlite and one league's id, not a scope; counts that league's placed schools with every row filtered by that league id; run only on the made-up seed and in seed/demo-places tests",
  ],
  [
    databasePackage.seededDemoPlaces,
    "development-only (step 2.361): makes its own PGlite in memory, loads only the made-up demo league into it and reads its schools' points back; reaches no other database; tested in apps/web demo-association-places.test.ts",
  ],
  [
    databasePackage.checkSourceTotals,
    "staff check (step 2.80): takes a PGlite and one league's short name, not a scope; only reads, every query carries the league's id (standings_rows, season_player_totals, seasons); tested in transfers/source-totals.test.ts",
  ],
  [
    databasePackage.checkSourceTotalsInFolder,
    'opens a PGlite folder on disk (never an address) and runs checkSourceTotals on it',
  ],
  [
    databasePackage.readLeagueStructure,
    'reads and checks a structure file on disk (step 2.271); no database, no league rows',
  ],
  [
    databasePackage.loadLeagueStructure,
    'development and founder tool (step 2.271): takes a PGlite or an opened target, not a scope; finds one league, its current season and one account by name; reads that league’s divisions and teams of that season by direct statements that carry its league id (the login’s own session, outside the fence); changes it only through stores fenced to it (each transaction sets its league) and its commands (own cases)',
  ],
  [
    databasePackage.loadLeagueStructureInFolder,
    'opens a PGlite folder on disk (never an address) and runs loadLeagueStructure on it',
  ],
  [
    databasePackage.transferTrackerGamesInFolder,
    'opens a PGlite folder on disk (never an address) and runs transferTrackerGames on it',
  ],
  [databasePackage.isDatabaseAddress, 'tells an address from a folder name; runs nothing'],
  [
    databasePackage.connectCauseOf,
    'reads a failed connection’s error code (record 082); runs nothing and reads no row',
  ],
  [
    databasePackage.serverCodeOf,
    'reads the server’s own code from a failed connection (step 2.203); runs nothing and reads no row',
  ],
  [
    databasePackage.openLeagueMakingTarget,
    'staff tool (step 2.125, record 057): opens a PGlite folder, or the migration login and the app login of a hosted database; each reads the catalog only (live_stats, current_database, the server start time); no league rows',
  ],
  [
    databasePackage.countLiveGames,
    'release command (step 2.95, T-158): as the migration login, one count of the games marked live across every league, read before any change is applied; returns a number only, no league, game or person',
  ],
  [
    databasePackage.leagueNamedByShortName,
    'hosted terminal runs (step 2.271 fix 1): as the migration login, the name and state of the one league the typed short name names, shown before the question so the person checks it; no other league, no team, person or game',
  ],
  [
    databasePackage.openMigrationTarget,
    'release command (step 2.95, record 101): opens a PGlite folder, or the migration login alone of a hosted database; reads the catalog only (live_stats, current_database, the server start time); no league rows',
  ],
  [
    databasePackage.previewNewLeague,
    'staff tool (step 2.125): asks each login what it may do (catalog only), then as the migration login reads the migration log, whether one short name is held (find_league_by_slug) and whether two emails have accounts; no league rows',
  ],
  [
    databasePackage.makeLeague,
    "staff tool (step 2.125): asks the logins and the migration log again, as the migration login checks one short name and makes accounts by email (removing those it made if no league is made), then reaches the one new league only through createLeague with its first season (own case), under the app's login on a hosted database, fenced to that league",
  ],
  [
    databasePackage.previewLeagueRemoval,
    "staff tool (step 2.150, record 063): asks the logins as makeLeague does, then as the migration login reads the one league one short name names (find_league_by_slug), that league's own rows and league_removal_problems for it, and two accounts (staff by email, the league's owner); changes nothing",
  ],
  [
    databasePackage.removeLeague,
    "staff tool (step 2.150, record 063): the preview's reads again, then reaches the one league only through removeDraftLeague (own case), in a transaction set to that league and account, where remove_draft_league refuses any other (schema/league-removal.test.ts); then removes that league's owner's account only through removeUnusedAccount; tested two leagues at once in league-making/remove-league.test.ts",
  ],
  [
    databasePackage.previewLeagueRestore,
    "staff restore tool (step 2.133): asks the logins as removeLeague does, then as the migration login reads the one league one short name names (find_league_by_slug), that league's own row, and our staff member's account by email; changes nothing",
  ],
  [
    databasePackage.restoreLeague,
    "staff restore tool (step 2.133): the preview's reads again, then reaches the one league only through leagues.restore_deleted (own case), in a transaction set to that league and account, where restore_deleted_league refuses any other; its unfinished work is read and queued in that transaction's own league (current_league_id())",
  ],
  [
    databasePackage.copySeasonSetup,
    "reached only through leagues.start_season (own case), after the command found the program's current season in its own league; every read and write names scope.leagueId (step 2.130, T-378)",
  ],
  [
    databasePackage.findCurrentSeasonId,
    "one id, its read filtered by scope.leagueId; reached only through leagues.start_season (own case); the harness's target season is not current, so a case of its own would reach nothing (step 2.130)",
  ],
  [sponsorOf, 'turns a sponsor row already read into the returned shape; runs no SQL (step 2.283)'],
  [
    databasePackage.findSeasonIdBySlug,
    'one id, its read filtered by scope.leagueId; reached only through leagues.choose_type (own case), when the league has no current season, to reuse the season an unfinished set-up made (step 2.269, fix 1)',
  ],
  [
    databasePackage.seasonIsArchived,
    'a yes or no about one season, its read filtered by scope.leagueId; reached through the archived-season checks of the commands that have cases (step 2.130, T-377)',
  ],
]);

/**
 * T-221: lookups that must answer before any league is set, so they cannot be fenced
 * to one league and no two-league case can hold them. Each goes through one narrow
 * database function that runs as the tables' owner, answers one question for one
 * value at a time and returns the fewest columns; the function itself is reviewed and
 * listed in schema/app-role.test.ts. Adding to this list is a review too.
 */
const narrowLookups = new Map<unknown, string>([
  [
    databasePackage.findLeagueByShortName,
    'the league one short name in an address names (find_league_by_slug): id, short name, state',
  ],
  // Record 052: the account functions of record 008. Each answers for one sign-in or
  // one account only. The first three read or write no league's data; eraseAccount
  // does write across leagues, by design: in every league it ends that one account's
  // grants, removes its game assignments and scoring sessions, empties the email on
  // the invitations it accepted and its address on those never accepted, and empties in
  // place each league's person linked to a profile that goes (T-529); nothing else.
  [
    databasePackage.findAccountOfSignIn,
    'the account one sign-in id is (account_of_sign_in): the account id only, no email taken',
  ],
  [
    databasePackage.accountForSignIn,
    'the account for a proved sign-in (account_for_sign_in): finds, links or makes; returns an id only',
  ],
  [
    databasePackage.createOwnProfile,
    "the own profile of the account set (create_own_profile): that account's personal rows only",
  ],
  // Record 066: the product's one read across leagues for an ordinary person, by design.
  // Step 2.137 (0049, T-864, S-251): an address that bounced or complained is blocked for
  // every league, by design, and kept as its key only. Each asks or lifts the block on the
  // one key given, through its owner-run function; no league's row is read or returned.
  [
    databasePackage.emailAddressBlocked,
    'which block stops the transaction league’s email to the key of the one address given (email_address_blocked): bounced, complained (that league’s own) or null, no league row read',
  ],
  [
    databasePackage.liftEmailBlock,
    'lifts one block on the key of the one address given (lift_email_block): the hard bounce’s, or the complaint of the transaction’s own league only; a yes or no, no league row read or written; tested in email-deliveries-store.test.ts',
  ],
  // Step 2.289 (0052, T-923): the day's count of "Start a league", across every league by
  // design, of the account set only; tested in count-leagues-started-today.test.ts and, the
  // lock, in tests/real-postgres/start-league-race.test.ts.
  [
    databasePackage.countLeaguesStartedToday,
    "how many leagues the account set started itself in the last 24 hours (leagues_started_today), after taking that account's starting lock: one number, no league row returned",
  ],
  [
    databasePackage.listProgramsSeenByAccount,
    "the league's programs only for the account set when it belongs there (my_leagues) or the league is published or archived; a stranger to a draft league gets nothing; tested in list-programs-seen-by-account.test.ts",
  ],
  [
    databasePackage.listMyLeagues,
    "the leagues of the account set (my_leagues): no argument, that account's own owner, role and roster rows only, the fewest columns, no league in the bin; tested in list-my-leagues.test.ts",
  ],
  // Step 2.133 part 2 (O-11, S-150): the leagues the account set owns, as deleting it sees
  // them; tested in list-my-owned-leagues.test.ts.
  [
    databasePackage.listMyOwnedLeagues,
    "the leagues the account set owns (my_owned_leagues): no argument, that account's own leagues only, not deleted or deleted within 30 days, id, short name, name and deleted",
  ],
  // Step 2.91 (T-569): the nightly timer's one read past the fence, every league's id
  // and nothing else; tested in stores/nightly-bin-commands.test.ts.
  [
    databasePackage.listLeagueIdsForNightly,
    'every league’s id and nothing else (league_ids_for_nightly_jobs), for the worker’s nightly timer; no name, status or row of a league table',
  ],
  // Step 2.128 (T-458): a change of email, for the account set only; neither reads nor
  // writes a league's data, nor says whose an address is; tested in change-own-email.test.ts.
  [
    databasePackage.emailFreeForOwnAccount,
    'whether no other account holds an address (email_free_for_own_account): a yes or a no only',
  ],
  [
    databasePackage.changeOwnEmail,
    "moves the address of the account set (change_own_email): that account's own row only, or taken",
  ],
  [
    databasePackage.eraseAccount,
    "erases the account set (erase_account): its personal rows and sign-in rows, and writes across leagues by design (T-52): that account's grants ended, its game assignments and scoring sessions removed, its accepted invitations' email emptied and its address taken off those never accepted, and each league's person linked to a profile that goes emptied in place (T-529); tested in erase-account.test.ts",
  ],
]);

/** The exported functions that are commands (made by defineCommand). */
const commandsIn = (found: readonly ExportedFunction[]) =>
  found.filter((f) => typeof (f.value as { commandName?: unknown }).commandName === 'string');

type FoundHandler = { where: string; handler: { type: string; handle: unknown } };

/** Exported objects shaped like an event handler (onEvent): a type and a handle. */
const foundHandlers = (scan: ScannedModules): FoundHandler[] =>
  [...scan].flatMap(([file, exports]) =>
    Object.entries(exports).flatMap(([name, value]) => {
      const handler = value as { type?: unknown; handle?: unknown } | null;
      return typeof handler?.type === 'string' && typeof handler.handle === 'function'
        ? [{ where: `${file}: ${name}`, handler: { type: handler.type, handle: handler.handle } }]
        : [];
    }),
  );
const handlersIn = (scan: ScannedModules) => foundHandlers(scan).map((f) => f.where);

/** Handlers found with no case of their own, or missing from core's eventHandlers. */
const handlersUncovered = (found: readonly FoundHandler[]) => {
  const listed = new Set<unknown>(eventHandlers.map((h) => h.handle));
  const cased = subjects();
  return found
    .filter(({ handler }) => !listed.has(handler.handle) || !cased.has(handler.handle))
    .map((f) => f.where);
};

let modules: ScannedModules;
let functions: ExportedFunction[];
let coreModules: ScannedModules;
let coreCommands: ExportedFunction[];
beforeAll(async () => {
  modules = await scanModules(root, scanned);
  functions = exportedFunctions(modules);
  coreModules = await scanModules(root, coreScanned);
  coreCommands = commandsIn(exportedFunctions(coreModules));
});
const subjects = () => new Set<unknown>(registeredIsolationCases().map((c) => c.subject));
const covered = () =>
  new Set([...subjects(), ...reachNoLeagueData.keys(), ...narrowLookups.keys()]);

const everyCommand = () => [...commands.values(), ...callerOnlyCommands.values()];
const registered = () => new Set<unknown>(everyCommand());
const commandFile = '../core/src/modules/leagues/commands/set-league-name.ts';

describe('every query and command is in the two-league harness (T-65)', () => {
  it('finds the package index and every query and command file, and no tests', () => {
    const files = [...modules.keys()];
    expect(files).toEqual(expect.arrayContaining(['index.ts', 'src/queries/list-programs.ts']));
    const all = [...files, ...coreModules.keys()];
    expect(all.some((file) => /\.test(-helper)?\.ts$/.test(file))).toBe(false);
    expect(functions.map((f) => f.where)).toContain('index.ts: listPrograms');
    expect(coreCommands.map((f) => f.where)).toContain(`${commandFile}: setLeagueName`);
  });

  it('every exported function has an isolation case or a reviewed reason', () => {
    expect(uncoveredFunctions(functions, covered())).toEqual([]);
  });

  it("every command exported anywhere in core has a case and is in core's registry", () => {
    expect(uncoveredFunctions(coreCommands, subjects())).toEqual([]);
    expect(uncoveredFunctions(coreCommands, registered())).toEqual([]);
    const found = new Set(coreCommands.map((f) => f.value));
    expect(everyCommand().filter((c) => !found.has(c))).toEqual([]);
  });

  it("every event handler in core is in core's eventHandlers, which the command cases run, and has a case", () => {
    const found = foundHandlers(coreModules);
    expect(found.map((f) => f.where)).toEqual(
      expect.arrayContaining([
        '../core/src/modules/standings/on-game-result.ts: rebuildOnGameFinalized',
      ]),
    );
    expect(handlersUncovered(found)).toEqual([]);
    // And the other way: every handler the apps run is one the scan finds.
    const handles = new Set(found.map((f) => f.handler.handle));
    expect(eventHandlers.filter((h) => !handles.has(h.handle)).map((h) => h.type)).toEqual([]);
  });

  it('reports a planted handler with no case and not in eventHandlers', () => {
    const planted: ScannedModules = new Map([
      ['../core/src/x.ts', { onRename: { type: 'leagues.name_changed', handle: () => {} } }],
    ]);
    expect(handlersUncovered(foundHandlers(planted))).toEqual(['../core/src/x.ts: onRename']);
  });

  it('names no case or reason for a function the scan does not find', () => {
    const found = new Set<unknown>([
      ...[...functions, ...coreCommands].map((f) => f.value),
      ...foundHandlers(coreModules).map((f) => f.handler.handle),
    ]);
    const stale = [...subjects(), ...reachNoLeagueData.keys(), ...narrowLookups.keys()].filter(
      (f) => !found.has(f),
    );
    expect(stale).toEqual([]);
  });

  it('reports a planted query with no case, by file and name, inside objects too', () => {
    const listEverything = () => [];
    const planted: ScannedModules = new Map<string, Record<string, unknown>>([
      ['src/queries/list-programs.ts', { listPrograms: databasePackage.listPrograms }],
      ['src/queries/deep/list-everything.ts', { listEverything, everythingColumns: ['id'] }],
      ['src/queries/grouped.ts', { programQueries: { all: listEverything, count: 3 } }],
      // The same name as a covered query, but another function.
      ['src/queries/impostor.ts', { listPrograms: () => [] }],
    ]);
    expect(uncoveredFunctions(exportedFunctions(planted), covered())).toEqual([
      'src/queries/deep/list-everything.ts: listEverything',
      'src/queries/grouped.ts: programQueries.all',
      'src/queries/impostor.ts: listPrograms',
    ]);
  });

  it('reports a planted command anywhere in core with no case and not in the registry', () => {
    const plantedCommand = Object.assign(() => undefined, { commandName: 'leagues.planted' });
    const helper = () => undefined;
    const planted: ScannedModules = new Map([
      ['../core/src/somewhere/planted.ts', { plantedCommand, helper }],
    ]);
    const found = commandsIn(exportedFunctions(planted));
    const where = ['../core/src/somewhere/planted.ts: plantedCommand'];
    expect(uncoveredFunctions(found, subjects())).toEqual(where);
    expect(uncoveredFunctions(found, registered())).toEqual(where);
  });

  it('reports a planted event handler', () => {
    const planted: ScannedModules = new Map([
      ['../core/src/x.ts', { onRename: { type: 'leagues.name_changed', handle: () => {} } }],
    ]);
    expect(handlersIn(planted)).toEqual(['../core/src/x.ts: onRename']);
  });
});

// Step 2.238 (T-469): a SECURITY DEFINER function runs as its owner, past the league
// fence, so each one the app's role may run is a review. Its reason stands beside it in
// reviewed-definers.ts, which the start-up guard reads; this holds that list to exactly
// the security-definer functions, of any return type, in any schema, whoever may run them
// (T-499). Since step 2.124 that is wider than the schemas app_user may use: one (0069's
// may_listen) is in a schema only Supabase's browser roles may use, and the guard reports
// it to any login that reaches it.
describe('every security-definer function the migrations make is reviewed (T-469, T-499)', () => {
  it('lists each, with its reason, and nothing the migrations do not make', async () => {
    const db = await freshSchema();
    try {
      const { rows } = await db.query<{ signature: string }>(`
        select quote_ident(n.nspname) || '.' || quote_ident(p.proname) || '(' ||
          pg_get_function_identity_arguments(p.oid) || ')' as signature
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where p.prosecdef and n.nspname !~ '^pg_' and n.nspname <> 'information_schema'
        order by 1`);
      expect([...reviewedDefiners.keys()].sort()).toEqual(rows.map((row) => row.signature));
      // 16 before; 18 with step 2.91's two (the nightly bin and
      // sign-in tidy), 19 with step 2.211's newest_migration(), 20 with step
      // 2.133's purge_deleted_league(), 22 with step 2.209 part 2's record_worker_beat()
      // and worker_health_figures(), 24 with step 2.133 part 2's my_owned_leagues() and
      // check_owner_not_erased(), 26 with its claim_sign_in_removals() and
      // settle_sign_in_removal() (T-695), 27 with its sign_in_removals_waiting() (T-702),
      // 28 with step 2.133 part 3's lock_ownership_accounts() (T-719), 29 with
      // step 2.231's access_list_names() (T-802), 32 with step 2.137's email_address_blocked(),
      // block_email_address() and unblock_email_address() (T-864); fix 1 lift_email_block(),
      // fix 2 forget_former_email_key() (T-875); 35 with step 2.289's leagues_started_today()
      // (T-923); 36 with step 2.124's live_listening.may_listen() (T-233), the one app_user
      // may not use.
      expect(rows.length).toBe(36);
      for (const [signature, reason] of reviewedDefiners) {
        expect(reason.length, signature).toBeGreaterThan(40);
      }
    } finally {
      await db.close();
    }
  });
});
