// THE PUBLIC STANDINGS AND STATISTICS PAGES' LOCAL STAND-IN. FOR LOCAL WORK AND TESTS ONLY.
//
// The standings and statistics pages (step 2.43) on the one made-up world
// (stand-in-world.ts): the same core queries run here as on the database, over the
// standings rows and player totals core itself worked out from the season's results, so
// a score typed in the games area or a tracked game that ends moves them. A team's roster
// (step 2.44) is the one Admin → Teams keeps, its lines made by core's one
// publicRosterLine (names through the one name function, T-81).
import { readPlayerPage, readStandings } from '@srleagues/core';
import type { NamePolicyOf } from './name-policy-of.ts';
import { worldPlayerPageStore, worldPlayerPages } from './stand-in-player-page.ts';
import type { PublicStatsPorts, PublicStatsSettings } from './public-stats.ts';
import {
  worldLeadersForFoulsAndTurnovers,
  worldMinimumGames,
  worldPublicRoster,
  worldPublicSeasons,
} from './stand-in-world-reads.ts';
import { worldStandingsRead } from './stand-in-world-standings.ts';
import type { World } from './stand-in-world.ts';

export { adultTeams, standInSeasonIds, youthTeams } from './stand-in-world-seed.ts';

export function standInPublicStats(
  world: World,
  /** How each league shows names: its own privacy settings (T-81). */
  namePolicyOf: NamePolicyOf,
): PublicStatsPorts {
  const settingsOf = async (leagueId: string): Promise<PublicStatsSettings> => {
    const s = await world.read(leagueId);
    return {
      // A league whose audience is not known counts as youth: the careful reading (R-15).
      audience: s?.audience ?? 'youth',
      namePolicy: await namePolicyOf(leagueId),
      // The league's own rule, as League settings saves it (P7 §6; 3 to start).
      minimumGames: worldMinimumGames(s),
      leadersForFoulsAndTurnovers: worldLeadersForFoulsAndTurnovers(s),
    };
  };
  return {
    seasonsOf: async (leagueId) => worldPublicSeasons(await world.read(leagueId)),
    settingsOf,
    readStoreOf: (leagueId) => worldStandingsRead(() => world.read(leagueId), world.now),
    // The world runs one transaction at a time: its reads and its settings agree already.
    // A roster's names follow the same settings the statistics are shown by.
    // One page read has one "today" (R-28): the statistics and the roster read who is a
    // child on the same day, as the database's one snapshot transaction does.
    statisticsOf: async (leagueId, work) => {
      const settings = await settingsOf(leagueId);
      const moment = world.now();
      return work({
        store: worldStandingsRead(
          () => world.read(leagueId),
          () => moment,
        ),
        settings,
        rosterOf: async (teamId, viewer) =>
          worldPublicRoster(
            await world.read(leagueId),
            teamId,
            { viewer, policy: settings.namePolicy },
            moment,
          ),
        rostersOf: async (teamIds, viewer) => {
          const world_ = await world.read(leagueId);
          // As the database's read: only teams with someone to show are in the answer.
          return new Map(
            teamIds
              .map(
                (teamId) =>
                  [
                    teamId,
                    worldPublicRoster(
                      world_,
                      teamId,
                      { viewer, policy: settings.namePolicy },
                      moment,
                    ),
                  ] as const,
              )
              .filter(([, roster]) => roster.lines.length > 0),
          );
        },
      });
    },
    playerPagesOf: async (leagueId) => worldPlayerPages(await world.read(leagueId)),
    // One page read has one "today" (R-28), as statisticsOf above.
    playerPageOf: async (leagueId, personId, viewer, stage) => {
      const settings = await settingsOf(leagueId);
      const moment = world.now();
      return readPlayerPage(
        worldPlayerPageStore(
          () => world.read(leagueId),
          () => moment,
        ),
        {
          personId,
          pages: await worldPlayerPages(await world.read(leagueId)),
          viewing: { leagueId, viewer, audience: settings.audience, policy: settings.namePolicy },
          ...(stage === undefined ? {} : { stage }),
        },
      );
    },
    standingsOf: (leagueId, seasonId) =>
      readStandings(
        worldStandingsRead(() => world.read(leagueId), world.now),
        { seasonId },
      ),
  };
}
