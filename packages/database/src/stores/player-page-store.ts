// The player's page reads (core's PlayerPageStore, step 2.131), bound to one league scope:
// the standings reads it shares, the seasons a visitor may pick, and one person's lines.
import type { PlayerPageStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { listPlayerGames, listPublicSeasons } from '../queries/index.ts';
import { standingsReadStore } from './standings-read-store.ts';

/** A database id: anything else names no one, and is never sent to the database. */
const idShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function playerPageStore(scope: LeagueScope): PlayerPageStore {
  const standings = standingsReadStore(scope);
  return {
    findSeason: standings.findSeason,
    seasonStatKeys: standings.seasonStatKeys,
    teams: standings.teams,
    playerTeams: standings.playerTeams,
    people: async (personIds) => {
      const ids = personIds.filter((id) => idShape.test(id));
      return ids.length === 0 ? [] : standings.people(ids);
    },
    seasons: async () =>
      (await listPublicSeasons(scope)).map((season) => ({ id: season.id, name: season.name })),
    playerGames: async (personId) =>
      idShape.test(personId) ? listPlayerGames(scope, personId) : [],
  };
}
