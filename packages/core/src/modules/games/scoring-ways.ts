// The two ways every game is scored (S-222, step 2.265; P7 §5.2): "Live" (the tracker) and
// "Fill in stats" (the box score entered afterwards). One rule for every page that offers
// them (the public card and page, the scorekeeper's list, Games, the tracker's address), so
// they never disagree (T-843).

/** What the rule reads of a game: where it stands, and its day in the league's time zone. */
export type ScoringWaysGame = {
  readonly status: string;
  /** The game's start, or null while it has no date. */
  readonly startsAt: string | null;
  /** The day it is played in the league's time zone (YYYY-MM-DD). */
  readonly day: string;
};

/**
 * Whether "Live" is offered: a game being played, which is ended only in the tracker
 * (S-46), or a game still to play whose day has not passed in the league's time zone (a
 * game with no date yet included). A game over, put off or called off, or one still to
 * play whose day has passed, is never scored live afterwards: it offers "Fill in stats"
 * only. `today` is the league's today (YYYY-MM-DD), by the same clock as the game's day.
 */
export function liveScoringOffered(game: ScoringWaysGame, today: string): boolean {
  if (game.status === 'live') return true;
  if (game.status !== 'scheduled') return false;
  return game.startsAt === null || game.day >= today;
}
