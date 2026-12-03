// THE PLAYER'S PAGE ON THE LOCAL STAND-IN. FOR LOCAL WORK AND TESTS ONLY.
//
// Core's PlayerPageStore (step 2.131) over the one made-up world: the standings reads it
// shares (stand-in-world-standings.ts), the seasons a visitor may pick and one person's
// lines in the decided games not in the bin, as queries/list-player-games.ts reads them;
// and the league's own switch for player pages, read by core's readPlayerPages.
import { readPlayerPages, type PlayerPagesState, type PlayerPageStore } from '@srleagues/core';
import { worldPublicSeasons } from './stand-in-world-reads.ts';
import { worldStandingsRead } from './stand-in-world-standings.ts';
import type { ReadWorld } from './stand-in-world.ts';

const decided = (status: string) => status === 'final' || status === 'forfeit';

export function worldPlayerPageStore(
  read: () => Promise<ReadWorld | undefined>,
  now: () => Date,
): PlayerPageStore {
  const standings = worldStandingsRead(read, now);
  return {
    findSeason: standings.findSeason,
    seasonStatKeys: standings.seasonStatKeys,
    teams: standings.teams,
    playerTeams: standings.playerTeams,
    people: standings.people,
    seasons: async () =>
      worldPublicSeasons(await read()).map((season) => ({ id: season.id, name: season.name })),
    playerGames: async (personId) => {
      const s = await read();
      const games = new Map(
        (s?.games ?? []).filter((g) => !g.binned && decided(g.status)).map((g) => [g.id, g]),
      );
      return (s?.lines ?? []).flatMap((line) => {
        const game = games.get(line.gameId);
        if (line.personId !== personId || game === undefined) return [];
        return [
          {
            gameId: game.id,
            ...(game.playoff === true ? { playoff: true as const } : {}),
            seasonId: game.seasonId,
            status: game.status,
            captureMode: game.captureMode,
            startsAt: game.startsAt,
            homeTeamId: game.homeTeamId,
            awayTeamId: game.awayTeamId,
            homeScore: game.homeScore,
            awayScore: game.awayScore,
            teamId: line.teamId,
            played: line.played,
            secondsPlayed: line.secondsPlayed,
            stats: line.stats,
          },
        ];
      });
    },
  };
}

/** The league's switch for player pages in the world (T-757). */
export async function worldPlayerPages(s: ReadWorld | undefined): Promise<PlayerPagesState> {
  return readPlayerPages({
    settingRows: async (key) =>
      (s?.settings ?? [])
        .filter((r) => r.key === key && r.place.level === 'league')
        .map((r) => ({
          level: r.place.level,
          document: r.document,
          version: r.version,
          savedAt: r.savedAt,
        })),
    // A league whose audience is not known counts as youth: the careful reading (R-15).
    leagueAudience: async () => s?.audience ?? 'youth',
  });
}
