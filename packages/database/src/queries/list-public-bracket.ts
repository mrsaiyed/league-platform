// A season's playoff bracket for the public schedule (step 2.304 part b, P7 §4.5): the
// layout as laid out, filled from its games and the standings' seeds by core's
// `bracketView` (T-943, the admin's own reading), with the name of each team it names.
// Only for a season the public may see; undefined otherwise, and when no bracket is laid
// out. Everything in the scope's league.
import { bracketView, type PublicBracket } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { findPublicSeason } from './find-public-season.ts';
import { listBracketGames } from './list-bracket-games.ts';
import { listBracketSeeds } from './list-bracket-seeds.ts';
import { listBracketSlots } from './list-bracket-slots.ts';
import { listSeasonTeams } from './list-season-teams.ts';

export async function listPublicBracket(
  scope: LeagueScope,
  seasonId: string,
): Promise<PublicBracket | undefined> {
  if ((await findPublicSeason(scope, { seasonId })) === undefined) return undefined;
  const layout = await listBracketSlots(scope, seasonId);
  if (layout.length === 0) return undefined;
  const gameIds = layout.flatMap((s) => (s.gameId === null ? [] : [s.gameId]));
  const view = bracketView(
    layout,
    await listBracketGames(scope, seasonId, gameIds),
    await listBracketSeeds(scope, seasonId),
  );
  const named = new Set(view.filled.flatMap((f) => [f.home, f.away, f.winner]));
  // The season's own teams, read by the season teams query (a removed team that played
  // stays named); only those the bracket names are kept.
  const teams = (await listSeasonTeams(scope, seasonId))
    .filter((t) => named.has(t.id))
    .map((t) => ({ id: t.id, name: t.name }));
  return { view, teams };
}
