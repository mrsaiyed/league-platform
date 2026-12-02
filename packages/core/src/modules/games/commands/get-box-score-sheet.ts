// What the box score grid shows for one game (P7 §5.2): the game, the players of both
// teams' rosters, the lines already saved (to correct a game reopened for it, or to see
// a decided one), and the stat columns its rules keep, plus any stat its lines already
// hold. It says whether the sheet can be saved now, and if not, why. It changes
// nothing, but runs in the same shape as a command (record 014), for whoever may score
// the game. It also says whether this reader may reopen it here, by the same check
// games.reopen_game makes, so the page offers only what the command would accept. A
// game scored with the live tracker is corrected in the tracker, even once final. In an
// archived or suspended league it still shows, locked by the league's state (T-519).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { boxScoreColumns } from '../box-score-columns.ts';
import { isDecided } from '../game-fields.ts';
import { gameScope, mayChangeGames, mayViewScoring, readOnlyStateOf } from '../policy.ts';
import type { GameLine, GameRecord, GameRosterPlayer, GamesTx } from '../ports.ts';
import { effectiveRulesOf } from '../season-rules-of.ts';
import { seasonFinalScoreOnly } from '../final-score-only.ts';
import { scoringNameSettingsOf } from '../queries/read-scoring-name-view.ts';

export type BoxScoreSheet = {
  readonly game: GameRecord;
  /** Whether this reader may reopen the game here: games.reopen_game would accept it. */
  readonly mayReopen: boolean;
  /**
   * Whether this reader may correct games at the game's program (games.reopen_game's own
   * check), whatever the sheet's lock: a game decided by hand while it had plays is
   * reopened by them through games.reopen_game, which hands it back to its tracker (S-46).
   */
  readonly mayCorrect: boolean;
  /**
   * For a game called off (postponed or cancelled): whether this reader may put it back,
   * by games.put_game_back's own check (games.results at its program). False otherwise.
   */
  readonly mayCallOff: boolean;
  readonly players: readonly GameRosterPlayer[];
  readonly lines: readonly GameLine[];
  readonly statKeys: readonly string[];
  /** Whether the grid asks for minutes played. */
  readonly minutes: boolean;
  /**
   * Whether the rules that apply to this game allow a tie (step 2.186): the games list's two
   * boxes refuse a tie at once when they do not, before asking "Make this final?".
   */
  readonly allowTies: boolean;
  /**
   * Its sport has no tracker (step 2.291, P7 §5.2): it takes its final score only, on
   * Games. Its sheet then holds no players, lines or columns, and is never "tracked".
   */
  readonly finalScoreOnly: boolean;
  /**
   * Null when the sheet can be saved; otherwise why not: the game is cancelled,
   * postponed (it waits for a new date and is not played yet: step 2.158), tracked live
   * (corrected in the tracker's grid, even once final), or decided (reopen it to correct
   * it). An archived or suspended league locks every game, before all else: its games
   * can be seen but not changed (U-9, T-519).
   */
  readonly locked:
    | 'archived'
    | 'suspended'
    | 'decided'
    | 'cancelled'
    | 'postponed'
    | 'tracked'
    | null;
};

export type GetBoxScoreSheetError = { readonly code: 'game-not-found' };

export const getBoxScoreSheet = defineCommand({
  name: 'games.get_box_score_sheet',
  permission: 'games.score',
  input: z.object({ gameId: z.uuid() }),
  // A read: open in an archived or suspended league too, where it offers nothing (T-519).
  allowed: (context, input, tx: GamesTx) => mayViewScoring(context, tx, input.gameId),
  run: async ({ context, input, tx }): Promise<Result<BoxScoreSheet, GetBoxScoreSheetError>> => {
    const game = await tx.games.find(input.gameId);
    if (game === undefined || game.binned) return fail({ code: 'game-not-found' });
    // One after another: they share the transaction's one connection.
    const rules = await effectiveRulesOf(tx, game);
    const finalScoreOnly = await seasonFinalScoreOnly(tx, game.seasonId);
    const players = finalScoreOnly
      ? []
      : await tx.games.listRoster(game.id, await scoringNameSettingsOf(tx));
    const lines = finalScoreOnly ? [] : await tx.games.listLines(game.id);
    const tracked =
      !finalScoreOnly && (game.status === 'live' || (await tx.games.hasPlays(game.id)));
    const columns = finalScoreOnly
      ? { statKeys: [], minutes: false }
      : boxScoreColumns(rules.statistics);
    const saved = lines.flatMap((line) => Object.keys(line.stats));
    const statKeys = [...new Set([...columns.statKeys, ...saved])];
    const readOnly = await readOnlyStateOf(tx);
    const locked =
      readOnly !== null
        ? readOnly
        : game.status === 'cancelled'
          ? 'cancelled'
          : game.status === 'postponed'
            ? 'postponed'
            : tracked
              ? 'tracked'
              : isDecided(game.status)
                ? 'decided'
                : null;
    const mayCorrect =
      context.accountId !== null &&
      (await mayChangeGames(context, tx, 'games.correct', await gameScope(tx, game.id)));
    const mayReopen = locked === 'decided' && mayCorrect;
    // Whether this reader may call the game off or put it back (games.results at its
    // program, as games.cancel_game and games.put_game_back check): asked only for a
    // game called off, whose page offers putting it back (step 2.158).
    const mayCallOff =
      (game.status === 'cancelled' || game.status === 'postponed') &&
      context.accountId !== null &&
      (await mayChangeGames(context, tx, 'games.results', await gameScope(tx, game.id)));
    return ok({
      game,
      mayReopen,
      mayCorrect,
      mayCallOff,
      players,
      lines,
      statKeys,
      minutes: columns.minutes || lines.some((line) => line.secondsPlayed !== null),
      locked,
      allowTies: rules.allowTies,
      finalScoreOnly,
    });
  },
});
