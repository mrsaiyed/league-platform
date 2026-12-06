// The two teams' rosters for the scorekeeper's device (T6 §4, T-115; record 054, T-258):
// which team is home and which away, and the players of each, with their names and
// numbers, stored on the device when the scorekeeper opens the game so the tracker can
// show them with no signal. The engine's state (games.read_tracker_state) names players
// by id only; this is where the names come from.
//
// It is a staff read, like the state: a team that shows its players to staff only
// (S-22) is listed in full, so only whoever may score the game may read it
// (`games.score`, mayScoreGame, read fresh, T-75). Only names and numbers are read,
// never birth dates or contact details (R-16). Players who have left the team since
// are listed and marked, as the box score grid lists them (R-17). It says how the game is
// recorded, as only a game recorded live is scored in the tracker. It changes nothing,
// but runs in the same shape as a command (record 014).
//
// Step 2.117 (record 058) added what the Players panel needs: whether the season wants
// unique numbers, and for each player whether they were added at a scorer's table, at
// which game, and whether they still wait for an admin's review (only then may the table
// rename them or take them off, S-45).
//
// Step 2.37 (S-73) added whether a level score may end the game: the device refuses End
// game at a level score at once, with or without a signal, when it may not. It is read
// from the rules the game is played under, the same ones the End tap is judged by
// (games.apply_tracker_commands), which stays the judge.
//
// Step 2.342 (S-393, T-1069): a game that keeps a side as a team (T-770) lists that side's
// stand-ins already in its saved plays as players of that team, so a scorer who reopens
// it can pick one; the door takes them (T-772). A stand-in has no name and no number: it
// is listed by a place after the team's own ("Player 3"), never left, never added at a
// table, so the table can neither rename nor take one off.
import { basketball } from '@srleagues/sports';
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordingOf } from '../game-fields.ts';
import { tablePlayersOf } from '../table-players.ts';
import { mayScoreGame } from '../policy.ts';
import type { GameRosterPlayer, SavedGameState, TrackerTx } from '../ports.ts';
import { readState, teamOfSide } from '../live-game.ts';
import { lowerId } from '../scoring-session.ts';
import { effectiveRulesOf, seasonRulesOf } from '../season-rules-of.ts';
import { keptForScoring } from '../statistic-of-tap.ts';
import { scoringNameSettingsOf } from '../queries/read-scoring-name-view.ts';
import { seasonFinalScoreOnly } from '../final-score-only.ts';

/** The game's two teams and their players, by team, roster order and name. */
export type TrackerRosters = {
  readonly gameId: string;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  /** How the game is recorded: only a game recorded live opens in the tracker. */
  readonly recording: ReturnType<typeof recordingOf>;
  /** Where the game stands (scheduled, live, final...): a game over is not entered again. */
  readonly status: string;
  /** The game's season wants unique numbers on a team (S-37). */
  readonly uniqueJerseys: boolean;
  /** A level score may end the game: the rules it is played under allow ties (S-73). */
  readonly allowTies: boolean;
  /** The statistics the season keeps, as the server takes taps (S-93, step 2.241). */
  readonly statistics: readonly string[];
  /** The league lets players be added at the scorer's table (S-6, step 2.71). */
  readonly mayAddPlayers: boolean;
  readonly players: readonly GameRosterPlayer[];
};

export type ReadTrackerRostersError = { readonly code: 'game-not-found' | 'final-score-only' };

export const readTrackerRosters = defineCommand({
  name: 'games.read_tracker_rosters',
  permission: 'games.score',
  input: z.object({ gameId: lowerId }),
  allowed: (context, input, tx: TrackerTx) => mayScoreGame(context, tx, input.gameId),
  run: async ({ input, tx }): Promise<Result<TrackerRosters, ReadTrackerRostersError>> => {
    const game = await tx.games.find(input.gameId);
    if (game === undefined || game.binned) return fail({ code: 'game-not-found' });
    // A sport with no tracker (step 2.291, T-933): its game is not opened in the tracker.
    if (await seasonFinalScoreOnly(tx, game.seasonId)) return fail({ code: 'final-score-only' });
    const roster = await tx.games.listRoster(game.id, await scoringNameSettingsOf(tx));
    const saved = await tx.liveGames.findState(game.id);
    const keptAs = saved?.sideAsTeam;
    const players =
      saved === undefined || keptAs === undefined
        ? roster
        : [...roster, ...standInsOf(saved, teamOfSide(game, keptAs), keptAs, roster)];
    const { uniqueJerseys } = (await seasonRulesOf(tx, game.seasonId)).rosters;
    const { allowTies } = await effectiveRulesOf(tx, game);
    const statistics = keptForScoring((await tx.games.findSeason(game.seasonId))?.rules);
    return ok({
      gameId: game.id,
      homeTeamId: game.homeTeamId,
      awayTeamId: game.awayTeamId,
      recording: recordingOf(game.captureMode),
      status: game.status,
      uniqueJerseys,
      allowTies,
      statistics,
      mayAddPlayers: (await tablePlayersOf(tx)) !== 'notAllowed',
      players,
    });
  },
});

/**
 * The stand-ins of the side kept as a team (T-770) in the order they first play, as players
 * of its team: each one in the saved plays on that side who is no one on its roster, given
 * a place after the team's own (S-393, T-1069).
 */
function standInsOf(
  saved: SavedGameState,
  teamId: string,
  side: basketball.Side,
  roster: readonly GameRosterPlayer[],
): GameRosterPlayer[] {
  const own = roster.filter((p) => p.teamId === teamId);
  const listed = new Set(own.map((p) => p.personId.toLowerCase()));
  const after = Math.max(0, ...own.map((p) => p.ordinal ?? 0));
  return Object.entries(basketball.derive(readState(saved.state)).players)
    .filter(([id, line]) => line.side === side && !listed.has(id.toLowerCase()))
    .map(([personId], i) => ({
      teamId,
      personId: personId.toLowerCase(),
      firstName: '',
      lastName: '',
      ordinal: after + i + 1,
      jerseyNumber: null,
      left: false,
      addedAtGameId: null,
      needsReview: false,
    }));
}
