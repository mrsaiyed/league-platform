// The awards' ports on the database (step 2.282): each read is one transaction set to the
// league it is for (T-28), opened as a page's read; a season id that is not a UUID is no
// row, asked of no database. The league's switch, audience and name rules are read in the
// same transaction as the awards, so a name is never shown by another moment's rules.
// The switch is read the most protective way (record 065, as readNamePolicy does): a stored
// `site.awards` row that cannot be read is OFF, never the default (fix 1, M5).
import {
  lookupSetting,
  publicSeasonAwards,
  publicSeasonHonours,
  publicViewer,
  readNamePolicy,
  siteAwards,
} from '@srleagues/core';
import type { CommandDeps } from '@srleagues/core';
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle, LeagueScope } from '@srleagues/database';
import type { ContentTx } from '@srleagues/core';
import type { AwardsPorts, SeasonHonourWinner } from './awards.ts';
import { coreEventHandlers } from './database-event-handlers.ts';
import { isDatabaseId } from './database-id.ts';

/** What these ports use of packages/database. */
export type AwardsQueries = Pick<
  typeof DatabaseModule,
  | 'withTransaction'
  | 'commandTransaction'
  | 'listSeasonAwards'
  | 'listPublicRoster'
  | 'listSettingValues'
  | 'findLeagueAudience'
  | 'contentStore'
  | 'jobsStore'
  | 'accessStore'
  | 'activityLogStore'
  | 'standingsStore'
  | 'gamesStore'
>;

/** The league's `site.awards` switch; a stored row that cannot be read reads as off. */
async function switchOn(database: AwardsQueries, scope: LeagueScope): Promise<boolean> {
  const rows = (await database.listSettingValues(scope, siteAwards.key, {})).filter(
    (row) => row.level === 'league',
  );
  const found = lookupSetting(siteAwards, rows);
  if (rows.length > 0 && found.source === 'default') return false;
  return found.value;
}

export function databaseAwards(
  database: AwardsQueries,
  db: DatabaseHandle,
  log: CommandDeps<ContentTx>['log'],
): AwardsPorts {
  return {
    // The content commands' one transaction, set to the session's league and account
    // (T-23, T-28), as the logos' are (database-logos.ts); core's event handlers read the
    // standings and games stores whatever the command, so the transaction holds them too.
    deps: {
      transaction: database.commandTransaction(db, (scope) => ({
        jobs: database.jobsStore(scope),
        content: database.contentStore(scope),
        access: database.accessStore(scope),
        activity: database.activityLogStore(scope),
        standings: database.standingsStore(scope),
        games: database.gamesStore(scope),
      })),
      // Core's handlers from the one place (database-event-handlers.ts), as every port's.
      events: coreEventHandlers<ContentTx>(),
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
              if (!(await switchOn(database, scope))) return undefined;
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
    seasonHonoursOf: async (leagueId, seasonId) =>
      isDatabaseId(seasonId)
        ? database.withTransaction(
            db,
            { leagueId },
            async (scope) => {
              const settingRows = (
                key: string,
                places: Parameters<typeof database.listSettingValues>[2],
              ) => database.listSettingValues(scope, key, places);
              if (!(await switchOn(database, scope))) return undefined;
              const rows = await database.listSeasonAwards(scope, seasonId.toLowerCase());
              if (rows.length === 0) return [];
              // An unknown audience is read as youth: the careful reading (R-15).
              const audience = (await database.findLeagueAudience(scope)) ?? 'youth';
              const policy = await readNamePolicy({ settingRows });
              const display = { viewer: publicViewer(leagueId), policy };
              // A team winner's roster as its public page reads it (S-259, T-81): its own
              // roster setting and the league's name rules, in this one transaction.
              return Promise.all(
                publicSeasonHonours(rows, { leagueId, audience, policy }).map(async (award) => ({
                  typeName: award.typeName,
                  winners: await Promise.all(
                    award.winners.map(
                      async (winner): Promise<SeasonHonourWinner> =>
                        winner.kind === 'team'
                          ? {
                              kind: 'team',
                              text: winner.text,
                              roster: await database.listPublicRoster(
                                scope,
                                winner.teamId,
                                display,
                              ),
                            }
                          : winner,
                    ),
                  ),
                })),
              );
            },
            { snapshot: 'page' },
          )
        : [],
    awardsShown: async (leagueId) =>
      database.withTransaction(db, { leagueId }, (scope) => switchOn(database, scope), {
        snapshot: 'page',
      }),
  };
}
