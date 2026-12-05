// Who gets the scorekeeper's admin, and which of their games it offers to open in the
// tracker (P4 §4, P7 §5.1). Used by my-games-page.tsx and the tracker's page.
import { readOnlyLeagueStatuses, scoringWays, type AdminArea, type MyGame } from '@srleagues/core';

/** Whether someone uses the admin only to score: Games is the one area open to them. */
export function scoresOnly(areas: readonly AdminArea[]): boolean {
  return areas.length === 1 && areas[0] === 'games';
}

/**
 * The ways a scorekeeper's game is scored (S-222, P7 §5.2), by the one rule every page
 * follows (scoringWays, T-843, T-851): "Live" (the tracker) while the game is being played,
 * is under way (line-ups set or a session opened), or is still to play and its day has not
 * passed (06:00 the next morning); "Fill in stats" (its box score grid in Games) while it is
 * still to play and no plays are recorded, its day passed or not. The main one is the way
 * the game is set to be recorded (S-245). Null for a game not scored here at all: not
 * scorable, or decided, put off or called off. `liveFrom` is the list's (liveFromOf).
 */
export function scoringWaysOf(
  game: Pick<
    MyGame,
    'status' | 'scorable' | 'recording' | 'startsAt' | 'day' | 'hasPlays' | 'scoringOpened'
  >,
  liveFrom: string,
  /** The league has switched live stats off (step 2.174, S-331): the list's own answer. */
  liveStatsOff = false,
): { readonly live: boolean; readonly fill: boolean; readonly main: 'live' | 'fill' } | null {
  if (!game.scorable) return null;
  const { live, fill } = scoringWays({ ...game, liveStatsOff }, liveFrom);
  if (!live && !fill) return null;
  const main = live && (game.recording === 'live' || !fill) ? 'live' : 'fill';
  return { live, fill, main };
}

/**
 * The scorekeeper's games in game-night order (step 2.33), so tonight's game is on the
 * first screen of a phone: games being played now, then today's games still to play,
 * then the days ahead, and last the games that will not be played as listed (final,
 * forfeited, postponed or cancelled). Within each, the list's own order (soonest first).
 */
export function gameNightOrder<G extends Pick<MyGame, 'status' | 'isToday'>>(
  games: readonly G[],
): readonly G[] {
  const rank = (game: G): number => {
    if (game.status === 'live') return 0;
    if (game.status !== 'scheduled') return 3;
    return game.isToday ? 1 : 2;
  };
  return games
    .map((game, index) => ({ game, index }))
    .sort((a, b) => rank(a.game) - rank(b.game) || a.index - b.index)
    .map(({ game }) => game);
}

/**
 * Whether games may be scored in a league in this state: not while it is archived or
 * suspended (U-9). Its games are then shown, as on the games list, but not scored.
 */
export function leagueScores(status: string): boolean {
  return !readOnlyLeagueStatuses.includes(status);
}

/**
 * Why games are not scored in a league in this state, to say which (U-9): archived or
 * suspended. Null for a league that scores.
 */
export function notScoredBecause(status: string): 'archived' | 'suspended' | null {
  if (leagueScores(status)) return null;
  return status === 'suspended' ? 'suspended' : 'archived';
}
