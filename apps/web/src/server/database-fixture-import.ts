// The admin's import screen on the database (step 2.75 fix 2, M5): the imports commands' own
// transaction, made of packages/database's stores, as the stand-in hands its one world's
// (stand-in-fixture-import.ts). Uploading a file (fixtures or people), its preview, applying
// it and undoing it all run on it, so every rule (who may import at which program, a
// duplicate chosen per row, the roster rules, the version checks, undo only while nothing
// changed) is the product's own. Each command is an ordinary league transaction set to the
// league and the account of its context, which comes from the session (T-23, T-28), never
// the request. The people and teams stores are Admin → Teams' own (database-admin-teams.ts),
// so a person an import adds is the one People lists and Teams puts on a roster.
//
// Reading an uploaded file once (`imports.run`) is the worker's (apps/worker's import job);
// on the made-up database, where no worker can reach it, the app does that turn itself
// (`readQueued`, made-up-import-read.ts). Elsewhere it is null.
//
// The page's reads beside the commands (the league's current season, the names of the
// season's teams and the league's venues) are transactions set to the league given; the
// page that asks is staff's (loadLeaguePage), and they name no person. An id that cannot be
// a row's is no row, asked of no database.
//
// packages/database is handed in, not imported: Node.js loads it when the app starts
// (container.ts), so Next.js never bundles it.
import {
  getScheduleDraft,
  type CommandDeps,
  type ImportScoresTx,
  type PeopleImportTx,
  type SchedulingTx,
} from '@srleagues/core';
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle, LeagueScope } from '@srleagues/database';
import { coreEventHandlers } from './database-event-handlers.ts';
import { isDatabaseId } from './database-id.ts';
import type { FixtureImportPorts, ImportNames } from './fixture-import-ports.ts';

/** The import's commands and the scores it records share one store set (step 2.336). */
type ImportAndScoresTx = PeopleImportTx & ImportScoresTx;

/** What these ports use of packages/database. */
export type FixtureImportQueries = Pick<
  typeof DatabaseModule,
  | 'withTransaction'
  | 'commandTransaction'
  | 'jobsStore'
  | 'importsStore'
  | 'schedulingStore'
  | 'peopleImportStore'
  | 'teamsStore'
  | 'divisionsStore'
  | 'peopleStore'
  | 'accessStore'
  | 'activityLogStore'
  | 'standingsStore'
  | 'gamesStore'
  | 'listLeagueSeasons'
  | 'listStaffSeasonTeams'
  | 'listVenues'
>;

export function databaseFixtureImport(
  database: FixtureImportQueries,
  db: DatabaseHandle,
  log: CommandDeps<PeopleImportTx>['log'],
  /** The worker's turn on the made-up database only (made-up-import-read.ts); else null. */
  readQueued: ((leagueId: string, importId: string) => Promise<void>) | null,
): FixtureImportPorts {
  const deps: CommandDeps<ImportAndScoresTx> = {
    transaction: database.commandTransaction(db, (scope: LeagueScope) => ({
      jobs: database.jobsStore(scope),
      imports: database.importsStore(scope),
      scheduling: database.schedulingStore(scope),
      people: database.peopleStore(scope),
      teams: database.teamsStore(scope),
      divisions: database.divisionsStore(scope),
      peopleImport: database.peopleImportStore(scope),
      access: database.accessStore(scope),
      activity: database.activityLogStore(scope),
      // Core's handlers read these two whatever the command (database-event-handlers.ts).
      standings: database.standingsStore(scope),
      games: database.gamesStore(scope),
    })),
    events: coreEventHandlers<ImportAndScoresTx>(),
    log,
    now: () => performance.now(),
  };
  // The draft read's own transaction: the scheduling store whole (as Admin → Schedule's).
  const draftDeps: CommandDeps<SchedulingTx> = {
    transaction: database.commandTransaction(db, (scope: LeagueScope) => ({
      jobs: database.jobsStore(scope),
      scheduling: database.schedulingStore(scope),
      access: database.accessStore(scope),
      activity: database.activityLogStore(scope),
      standings: database.standingsStore(scope),
      games: database.gamesStore(scope),
    })),
    events: coreEventHandlers<SchedulingTx>(),
    log,
    now: () => performance.now(),
  };
  return {
    deps,
    readQueued,
    // The season a league's files are imported into: the one marked current, first among
    // the league's seasons as listLeagueSeasons orders them (as Admin → Teams' own).
    currentSeasonOf: async (leagueId) => {
      if (!isDatabaseId(leagueId)) return undefined;
      const seasons = await database.withTransaction(db, { leagueId }, (scope) =>
        database.listLeagueSeasons(scope),
      );
      const current = seasons.find((season) => season.isCurrent);
      return current === undefined ? undefined : { id: current.id, name: current.name };
    },
    // The season's teams (none for a season not the league's) and the league's venues.
    namesOf: async (leagueId, seasonId): Promise<ImportNames> => {
      if (!isDatabaseId(leagueId) || !isDatabaseId(seasonId)) return { teams: {}, venues: {} };
      return database.withTransaction(db, { leagueId }, async (scope) => ({
        teams: Object.fromEntries(
          (await database.listStaffSeasonTeams(scope, seasonId.toLowerCase())).map((t) => [
            t.id,
            t.name,
          ]),
        ),
        venues: Object.fromEntries(
          (await database.listVenues(scope)).map((venue) => [venue.id, venue.name]),
        ),
      }));
    },
    // The draft read itself (step 2.227): its own rule decides who is told the count.
    draftChangeCount: async (context, seasonId) => {
      const read = await getScheduleDraft(context, { seasonId }, draftDeps);
      return read.ok ? (read.value.draft?.savedEdits ?? 0) : 0;
    },
  };
}
