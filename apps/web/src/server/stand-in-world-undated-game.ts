// LOCAL_UNDATED_GAME (step 2.129 fix 1). FOR LOCAL WORK AND TESTS ONLY. Gives the named
// made-up league one game with no date in the first round of its current season as the
// world is made, as a game brought in from the tracker can be: it is in a round but not
// on the published schedule, so the admin's home says it has no time yet. No screen makes
// such a game (Schedule and Games give every game a time), so this is how a browser test
// sees that line. A copy of a game still to be played, between the same teams.
import type { LeagueWorld } from './stand-in-world-state.ts';

/** The made-up game's id: fixed, so a test can find it. */
export const undatedGameId = '0a0d0a7e-0000-4000-8000-000000000129';

/** Adds the game; a league that is not there, or has no round or game to copy, stops the app. */
export function addUndatedGame(leagues: LeagueWorld[], slug: string): void {
  const league = leagues.find((l) => l.slug === slug);
  const seasonId = league?.currentSeasonId ?? null;
  const round = league?.rounds
    .filter((r) => r.seasonId === seasonId)
    .sort((a, b) => a.number - b.number)[0];
  const model = league?.games.find(
    (g) => g.seasonId === seasonId && !g.binned && g.status === 'scheduled' && g.startsAt !== null,
  );
  if (league === undefined || round === undefined || model === undefined) {
    throw new Error(
      `LOCAL_UNDATED_GAME: no made-up league "${slug}" with a round and a game to come in its current season.`,
    );
  }
  league.games = [
    ...league.games,
    {
      ...model,
      id: undatedGameId,
      roundId: round.id,
      startsAt: null,
      number: null,
      localDate: null,
      localTime: null,
      venueId: null,
      courtId: null,
    },
  ];
}
