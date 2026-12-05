// The sponsors' ports on the database (step 2.283): each read is one transaction set to the
// league it is for (T-28), opened as a page's read; a season id that is not a UUID is no
// row, asked of no database. The switch is read the most protective way (record 065, as
// the awards' is): a stored `site.sponsors` row that cannot be read is OFF, never the default.
import { lookupSetting, siteSponsors } from '@srleagues/core';
import type { CommandDeps, ContentTx, LogosTx } from '@srleagues/core';
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle, LeagueScope } from '@srleagues/database';
import { coreEventHandlers } from './database-event-handlers.ts';
import { isDatabaseId } from './database-id.ts';

/** The sponsors' transaction: content and the logo store (2.323). */
type SponsorsTx = ContentTx & LogosTx;
import type { SponsorsPorts } from './sponsors.ts';

/** What these ports use of packages/database. */
export type SponsorsQueries = Pick<
  typeof DatabaseModule,
  | 'withTransaction'
  | 'commandTransaction'
  | 'listSeasonSponsors'
  | 'listLeagueSeasons'
  | 'listPrograms'
  | 'listSponsoredSeasons'
  | 'listSeasonDivisions'
  | 'listSettingValues'
  | 'contentStore'
  | 'logosStore'
  | 'jobsStore'
  | 'accessStore'
  | 'activityLogStore'
  | 'standingsStore'
  | 'gamesStore'
>;

/** The league's `site.sponsors` switch; a stored row that cannot be read reads as off. */
async function switchOn(database: SponsorsQueries, scope: LeagueScope): Promise<boolean> {
  const rows = (await database.listSettingValues(scope, siteSponsors.key, {})).filter(
    (row) => row.level === 'league',
  );
  const found = lookupSetting(siteSponsors, rows);
  if (rows.length > 0 && found.source === 'default') return false;
  return found.value;
}

export function databaseSponsors(
  database: SponsorsQueries,
  db: DatabaseHandle,
  log: CommandDeps<ContentTx & LogosTx>['log'],
): SponsorsPorts {
  return {
    // The content commands' one transaction, as the awards' (database-awards.ts).
    deps: {
      transaction: database.commandTransaction(db, (scope) => ({
        jobs: database.jobsStore(scope),
        content: database.contentStore(scope),
        logos: database.logosStore(scope),
        access: database.accessStore(scope),
        activity: database.activityLogStore(scope),
        standings: database.standingsStore(scope),
        games: database.gamesStore(scope),
      })),
      events: coreEventHandlers<SponsorsTx>(),
      log,
      now: () => performance.now(),
    },
    seasonSponsorsOf: async (leagueId, seasonId) =>
      database.withTransaction(
        db,
        { leagueId },
        async (scope) => {
          if (!(await switchOn(database, scope))) return undefined;
          if (!isDatabaseId(seasonId)) return [];
          const rows = await database.listSeasonSponsors(scope, seasonId.toLowerCase());
          return rows.map((row) => ({
            name: row.name,
            link: row.link,
            tier: row.tier,
            divisionName: row.divisionName,
            logoId: row.logoId,
          }));
        },
        { snapshot: 'page' },
      ),
    sponsorSeasonsOf: async (leagueId) =>
      database.withTransaction(
        db,
        { leagueId },
        async (scope) => {
          const sponsored = new Set(await database.listSponsoredSeasons(scope));
          const all = await database.listLeagueSeasons(scope);
          // Current first; then the rest with sponsors, in the list's order (newest first).
          const shown = [
            ...all.filter((s) => s.isCurrent),
            ...all.filter((s) => !s.isCurrent && sponsored.has(s.id)),
          ];
          if (shown.length === 0) return [];
          const programs = await database.listPrograms(scope);
          const seasons = [];
          for (const season of shown) {
            const divisions = await database.listSeasonDivisions(scope, season.id);
            seasons.push({
              id: season.id,
              name: season.name,
              programName: programs.find((p) => p.id === season.programId)?.name ?? '',
              isCurrent: season.isCurrent,
              divisions: divisions.map((d) => ({ id: d.id, name: d.name })),
            });
          }
          return seasons;
        },
        { snapshot: 'page' },
      ),
    sponsorsShown: async (leagueId) =>
      database.withTransaction(db, { leagueId }, (scope) => switchOn(database, scope), {
        snapshot: 'page',
      }),
  };
}
