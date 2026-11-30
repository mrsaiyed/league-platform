// The logos' ports on the database (step 2.274): each read is one transaction set to the
// league it is for (T-28), opened as a page's read; an id that is not a UUID is no row,
// asked of no database.
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle } from '@srleagues/database';
import { isDatabaseId } from './database-id.ts';
import type { LogosPorts } from './logos.ts';

/** What these ports use of packages/database. */
export type LogosQueries = Pick<
  typeof DatabaseModule,
  'withTransaction' | 'findLogoFile' | 'listLogos'
>;

export function databaseLogos(database: LogosQueries, db: DatabaseHandle): LogosPorts {
  const page = { snapshot: 'page' } as const;
  return {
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
  };
}
