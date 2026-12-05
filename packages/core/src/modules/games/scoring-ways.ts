// The two ways every game is scored (S-222, step 2.265; P7 §5.2): "Live" (the tracker) and
// "Fill in stats" (the box score entered afterwards). One rule for every page that offers
// them (the public card and page, the scorekeeper's list, Games, the tracker's address), so
// they never disagree (T-843, T-851).

/**
 * The hour of the next morning, in the league's time zone, at which a game's day has passed
 * for live scoring (T-851): a late game first opened just after midnight still goes live.
 */
export const liveDayEndsAtHour = 6;

/**
 * The earliest day whose games still to play are offered "Live": the league's day as it was
 * `liveDayEndsAtHour` hours ago (T-851). `localNow` is the league's wall clock now
 * (YYYY-MM-DDTHH:MM...), by the store's clock. A store with a database works it out there.
 */
export function liveFromOf(localNow: string): string {
  const shifted = new Date(`${localNow.slice(0, 16)}:00.000Z`);
  shifted.setUTCHours(shifted.getUTCHours() - liveDayEndsAtHour);
  return shifted.toISOString().slice(0, 10);
}

/** What the rule reads of a game: where it stands, its day, and whether scoring began. */
export type ScoringWaysGame = {
  readonly status: string;
  /** The game's start, or null while it has no date. */
  readonly startsAt: string | null;
  /** The day it is played in the league's time zone (YYYY-MM-DD). */
  readonly day: string;
  /** The tracker holds plays of it (its line-ups count), by the store's rule (S-46). */
  readonly hasPlays: boolean;
  /** Plays, or a scoring session opened on it (held or lapsed): it is under way (T-851). */
  readonly scoringOpened: boolean;
  /**
   * Its sport has no tracker (step 2.291, P7 §5.2): never "Live"; what is entered afterwards
   * is the final score only. Left out, a sport with a tracker.
   */
  readonly finalScoreOnly?: boolean;
  /**
   * The league has switched live stats off (step 2.174, S-331): a game not yet under way is
   * never "Live"; one under way is finished live. Left out, live stats are on.
   */
  readonly liveStatsOff?: boolean;
};

/** Which of the two ways a game offers now. */
export type ScoringWays = { readonly live: boolean; readonly fill: boolean };

/**
 * The ways a game is scored now. "Live": a game being played, which is ended only in the
 * tracker (S-46); a game still to play that is under way (line-ups set or a scoring session
 * opened, T-851), whatever the clock says; or one still to play whose day has not passed
 * (a game with no date yet included). "Fill in stats": a game still to play with no plays,
 * its day passed or not; once the tracker holds plays it is ended there (S-46). A game over,
 * put off or called off offers neither. A sport with no tracker (step 2.291) never offers
 * "Live", and offers its final score while the game is still to play or live, plays or not.
 * With live stats switched off (S-331) a game still to play is "Live" only once under way.
 * `liveFrom` is liveFromOf the league's clock now.
 */
export function scoringWays(game: ScoringWaysGame, liveFrom: string): ScoringWays {
  // A game of a sport with no tracker that was live when its league took that sport has
  // no tracker to end it in: its final score is entered (step 2.291).
  if (game.status === 'live') {
    return game.finalScoreOnly === true ? { live: false, fill: true } : { live: true, fill: false };
  }
  if (game.status !== 'scheduled') return { live: false, fill: false };
  const live =
    game.finalScoreOnly !== true &&
    (game.scoringOpened ||
      (game.liveStatsOff !== true && (game.startsAt === null || game.day >= liveFrom)));
  return { live, fill: game.finalScoreOnly === true || !game.hasPlays };
}
