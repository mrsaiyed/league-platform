// What the games area draws for each game, worked out from what the commands and
// stores gave (no reading, no wording): who can do what to it, and what it shows.
import { allows, scoringWays, type AccessHolder, type MyGame } from '@srleagues/core';
import type { GameNames } from '../../server/games-area-ports.ts';
import type { ReopenView } from './reopen-view.ts';

export type GameRowView = {
  readonly id: string;
  readonly version: number;
  readonly status: 'scheduled' | 'live' | 'final' | 'forfeit' | 'postponed' | 'cancelled';
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly homeName: string;
  readonly awayName: string;
  /** Each team's own color, #rrggbb, for its shield; null: none (step 2.129 part 2). */
  readonly homeColor: string | null;
  readonly awayColor: string | null;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  /** A final game's overtime periods (P7 §5.6), for its card's pill; null when none is known. */
  readonly overtimePeriods: number | null;
  /** The old site's ruling sets its result (S-300): its reopen line says what goes with it. */
  readonly ruledForfeit?: true;
  readonly startsAt: string | null;
  readonly scorekeepers: readonly string[];
  /**
   * The live tracker has recorded plays of this game, still to be decided: it is ended in
   * the tracker, so it has no score boxes and no forfeit (S-46).
   */
  readonly hasPlays: boolean;
  /**
   * Plays are being recorded: a live game with plays, ended only in the tracker (S-46). A
   * game that is not live holds at most its line-ups (step 2.56): not this.
   */
  readonly playsRecorded: boolean;
  /** The tracker holds the line-ups of a game that has not started (step 2.56). */
  readonly lineupsSet: boolean;
  /**
   * "Live" is offered (S-222): the game is being played, or is still to play and its day
   * has not passed in the league's time zone, however it is set to be recorded.
   */
  readonly trackerLink: boolean;
  /**
   * The game is set to be recorded live, so "Live" is the main one of the two ways; else
   * "Fill in stats" is (S-245).
   */
  readonly liveFirst: boolean;
  /**
   * The box score grid is worth opening: to enter a sheet for a game not being
   * tracked, or to see and correct one entered as a box score (step 2.64).
   */
  readonly boxScoreLink: boolean;
  /** A final score may be entered. */
  readonly canScore: boolean;
  /** Forfeit may be recorded. */
  readonly canForfeit: boolean;
  /** Postpone is offered: a scheduled game, before it starts (step 2.158: it asks first). */
  readonly canPostpone: boolean;
  /** Cancel is offered: a scheduled or a postponed game (step 2.158: it asks first). */
  readonly canCancel: boolean;
  /** "Put this game back" is offered: a cancelled game, to whoever may cancel it (S-51). */
  readonly canPutBack: boolean;
  /** "Put it back on its date" is offered: a postponed game, to whoever may postpone (S-75). */
  readonly canRestore: boolean;
  /** The score a forfeit would record, winner's and loser's (the forfeit's question says it). */
  readonly forfeitScore: { readonly winner: number; readonly loser: number };
  /** For a final or forfeited game: how it is put right, or who can (reopen-view.ts). */
  readonly reopen: ReopenView | undefined;
};

const knownStatuses = ['scheduled', 'live', 'final', 'forfeit', 'postponed', 'cancelled'] as const;
const statusOf = (status: string): GameRowView['status'] =>
  knownStatuses.find((s) => s === status) ?? 'scheduled';

/** Whether the holder may change results at this game's program; the command checks again. */
export function mayChangeResult(holder: AccessHolder | undefined, programId: string): boolean {
  return (
    holder !== undefined && allows(holder, 'games.results', { type: 'program', id: programId })
  );
}

export function buildGameRows(
  games: readonly MyGame[],
  names: Pick<GameNames, 'teams' | 'teamColors' | 'scorekeepers'>,
  holder: AccessHolder | undefined,
  reopens: ReadonlyMap<string, ReopenView>,
  /**
   * The earliest day still offered "Live" (T-851, liveFromOf), by the clock the games' days
   * were read on.
   */
  liveFrom: string,
  /** The league has switched live stats off (step 2.174, S-331): listMyGames' answer. */
  liveStatsOff = false,
): readonly GameRowView[] {
  return games.map((game) => {
    const status = statusOf(game.status);
    // A postponed game waits for a new date (P7 §5.6): it is scored only once it is played
    // then, but it may be forfeited (S-75, step 2.158). A game with plays is ended in the
    // tracker (S-46): no score typed by hand, no forfeit, no paper sheet.
    // A sport with no tracker has none to end it in (step 2.291): its final score is typed,
    // plays or not.
    const open =
      (status === 'scheduled' || status === 'live') && (!game.hasPlays || game.finalScoreOnly);
    const mayChange = mayChangeResult(holder, game.programId);
    const callOff = game.scorable && mayChange && !game.inArchivedSeason;
    return {
      id: game.id,
      version: game.version,
      status,
      homeTeamId: game.homeTeamId,
      awayTeamId: game.awayTeamId,
      homeName: names.teams[game.homeTeamId] ?? '',
      awayName: names.teams[game.awayTeamId] ?? '',
      homeColor: names.teamColors[game.homeTeamId] ?? null,
      awayColor: names.teamColors[game.awayTeamId] ?? null,
      homeScore: game.homeScore,
      awayScore: game.awayScore,
      overtimePeriods: game.overtimePeriods,
      ...(game.ruledForfeit === true ? { ruledForfeit: true as const } : {}),
      startsAt: game.startsAt,
      scorekeepers: names.scorekeepers[game.id] ?? [],
      hasPlays: game.hasPlays,
      playsRecorded: game.hasPlays && status === 'live',
      lineupsSet: game.hasPlays && status !== 'live',
      trackerLink: scoringWays({ ...game, liveStatsOff }, liveFrom).live,
      liveFirst: game.recording === 'live',
      canScore: game.scorable && open,
      // A decided game's sheet is linked to whoever may view it (T-519), so an archived
      // league's box scores stay reachable (U-9); a game still to play only while scorable.
      // A sport with no tracker keeps no sheet (step 2.291): its final score only. In a
      // read-only league a tracked game's page (its grid shown locked) and a called-off
      // game's (it says it has no box score) are linked too, nothing else reaching them
      // there (step 2.327, S-356).
      boxScoreLink:
        !game.finalScoreOnly &&
        ((game.scorable && status === 'scheduled' && !game.hasPlays) ||
          (game.viewable &&
            (status === 'final' || status === 'forfeit') &&
            game.recording === 'box-score') ||
          (game.viewable &&
            !game.leagueScores &&
            (((status === 'final' || status === 'forfeit') && game.recording === 'live') ||
              status === 'cancelled' ||
              status === 'postponed'))),
      // A game with only its line-ups set may be forfeited too (step 2.56): a team that
      // did not come after line-ups were set.
      canForfeit:
        game.scorable &&
        mayChange &&
        (open || status === 'postponed' || (status === 'scheduled' && game.hasPlays)),
      // A scheduled game that holds line-ups from a scorer's table (it has "plays" by the
      // store's rule, but is not live) may still be postponed or cancelled: its line-ups
      // are kept, and the question says so (step 2.158).
      // None of the four in an archived season, a correction open on the game or not: the
      // commands refuse them there (gameInArchivedSeason, O-12, T-390).
      canPostpone: callOff && status === 'scheduled',
      canCancel: callOff && (status === 'scheduled' || status === 'postponed'),
      canPutBack: callOff && status === 'cancelled',
      canRestore: callOff && status === 'postponed',
      forfeitScore: game.forfeitScore,
      // Not only while scorable: an archived season's decided game is still corrected (O-12,
      // T-381); the view says who may (reopen-view.ts).
      reopen: game.leagueScores ? reopens.get(game.id) : undefined,
    };
  });
}
