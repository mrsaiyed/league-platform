// The awards' ports on the database (step 2.282): each read is one transaction set to the
// league it is for (T-28), opened as a page's read; a season id that is not a UUID is no
// row, asked of no database. The league's switch, audience and name rules are read in the
// same transaction as the awards, so a name is never shown by another moment's rules.
import { lookupSetting, publicSeasonAwards, readNamePolicy, siteAwards } from '@srleagues/core';
import type { CommandDeps } from '@srleagues/core';
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle } from '@srleagues/database';
import type { ContentTx } from '@srleagues/core';
import type { AwardsPorts } from './awards.ts';
import { isDatabaseId } from './database-id.ts';

/** What these ports use of packages/database. */
export type AwardsQueries = Pick<
  typeof DatabaseModule,
  | 'withTransaction'
  | 'commandTransaction'
  | 'listSeasonAwards'
  | 'listSettingValues'
  | 'findLeagueAudience'
  | 'contentStore'
  | 'jobsStore'
  | 'accessStore'
  | 'activityLogStore'
>;

export function databaseAwards(
  database: AwardsQueries,
  db: DatabaseHandle,
  log: CommandDeps<ContentTx>['log'],
): AwardsPorts {
  return {
    // The content commands' one transaction, set to the session's league and account
    // (T-23, T-28), as the logos' are (database-logos.ts).
    deps: {
      transaction: database.commandTransaction(db, (scope) => ({
        jobs: database.jobsStore(scope),
        content: database.contentStore(scope),
        access: database.accessStore(scope),
        activity: database.activityLogStore(scope),
      })),
      // The content commands raise no domain event: nothing else follows a rename.
      events: [],
      log,
      now: () => performance.now(),
    },
    seasonAwardsOf: async (leagueId, seasonId) =>
      isDatabaseId(seasonId)
        ? database.withTransaction(
            db,
            { leagueId },
            async (scope) => {
              const settingRows = (
                key: string,
                places: Parameters<typeof database.listSettingValues>[2],
              ) => database.listSettingValues(scope, key, places);
              const on = lookupSetting(
                siteAwards,
                (await settingRows(siteAwards.key, {})).filter((row) => row.level === 'league'),
              ).value;
              if (!on) return undefined;
              const rows = await database.listSeasonAwards(scope, seasonId.toLowerCase());
              if (rows.length === 0) return [];
              // An unknown audience is read as youth: the careful reading (R-15).
              const audience = (await database.findLeagueAudience(scope)) ?? 'youth';
              const policy = await readNamePolicy({ settingRows });
              return publicSeasonAwards(rows, { leagueId, audience, policy });
            },
            { snapshot: 'page' },
          )
        : [],
  };
}
