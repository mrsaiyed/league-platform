// The logos' ports on the database (step 2.274): each read is one transaction set to the
// league it is for (T-28), opened as a page's read; an id that is not a UUID is no row,
// asked of no database.
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle } from '@srleagues/database';
import type { CommandDeps } from '@srleagues/core';
import { isDatabaseId } from './database-id.ts';
import { coreEventHandlers } from './database-event-handlers.ts';
import type { LogoCommandsTx, LogosPorts } from './logos.ts';

/** What these ports use of packages/database. */
export type LogosQueries = Pick<
  typeof DatabaseModule,
  | 'withTransaction'
  | 'findLogoFile'
  | 'findLogo'
  | 'listLogos'
  | 'commandTransaction'
  | 'jobsStore'
  | 'teamsStore'
  | 'leaguesStore'
  | 'divisionsStore'
  | 'logosStore'
  | 'accessStore'
  | 'activityLogStore'
  | 'standingsStore'
  | 'gamesStore'
>;

export function databaseLogos(
  database: LogosQueries,
  db: DatabaseHandle,
  log: CommandDeps<LogoCommandsTx>['log'],
): LogosPorts {
  const page = { snapshot: 'page' } as const;
  return {
    // The logo commands' one transaction, set to the session's league and account (T-23,
    // T-28); core's event handlers read the standings and games stores whatever the
    // command, as in League settings' (database-admin-settings.ts).
    deps: {
      transaction: database.commandTransaction(db, (scope) => ({
        jobs: database.jobsStore(scope),
        teams: database.teamsStore(scope),
        leagues: database.leaguesStore(scope),
        divisions: database.divisionsStore(scope),
        logos: database.logosStore(scope),
        access: database.accessStore(scope),
        activity: database.activityLogStore(scope),
        standings: database.standingsStore(scope),
        games: database.gamesStore(scope),
      })),
      events: coreEventHandlers<LogoCommandsTx>(),
      log,
      now: () => performance.now(),
    },
    logoFile: async (leagueId, logoId) =>
      isDatabaseId(logoId)
        ? database.withTransaction(
            db,
            { leagueId },
            (scope) => database.findLogoFile(scope, logoId),
            page,
          )
        : undefined,
    logosOf: (leagueId) =>
      database.withTransaction(db, { leagueId }, (scope) => database.listLogos(scope), page),
    crestOf: (leagueId) =>
      database.withTransaction(db, { leagueId }, (scope) => database.findLogo(scope, null), page),
  };
}
