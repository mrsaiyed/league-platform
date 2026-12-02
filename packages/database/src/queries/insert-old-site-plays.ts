// Keeps a game's plays from the old site, in the scope's league (step 2.284, T-936). A game
// that has them already keeps them as they are: false, so a second transfer changes nothing.
// The game must be the scope's league's (old_site_plays_game refuses any other).
import type { NewOldSitePlays } from '@srleagues/core';
import type { JsonObject } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function insertOldSitePlays(
  scope: LeagueScope,
  value: NewOldSitePlays,
): Promise<boolean> {
  const row = await transactionOf(scope)
    .insertInto('old_site_plays')
    .values({
      league_id: scope.leagueId,
      game_id: value.gameId,
      // A list, as old_site_plays_plays_list asks: the generated insert type says an object
      // for every jsonb column.
      plays: JSON.parse(JSON.stringify(value.plays)) as JsonObject,
    })
    .onConflict((oc) => oc.columns(['league_id', 'game_id']).doNothing())
    .returning('game_id')
    .executeTakeFirst();
  return row !== undefined;
}
