// One change to a game from the games area's forms: the form's words become a games
// command's input, and the command runs with the context the server worked out from the
// session (T-23). Nothing here reads who is asking from the form.
//
// A final score sent twice (a double tap on "Yes, make it final": the first saves it, the
// second is refused as changed or already decided) is answered as saved when the game is
// now final with exactly the score that was asked (step 2.154), so the person reads
// "Saved", not that someone changed the game.
import {
  cancelGame,
  getBoxScoreSheet,
  postponeGame,
  putGameBack,
  recordFinalScore,
  recordForfeit,
  type CommandContext,
  type CommandDeps,
  type TrackerTx,
} from '@srleagues/core';
import { westernDigits } from './western-digits.ts';

export const gameActions = ['final', 'forfeit', 'postpone', 'cancel', 'putBack'] as const;
export type GameAction = (typeof gameActions)[number];

export function isGameAction(value: unknown): value is GameAction {
  return gameActions.some((a) => a === value);
}

/** What a form held: text only, by field name. */
export type GameFields = Readonly<Record<string, string | undefined>>;

export type GameActionResult =
  | {
      readonly ok: true;
      /**
       * A game put back (step 2.158): what it is now, and the games that took its place at
       * that time since, by id (put-game-back.ts).
       */
      readonly putBack?: {
        readonly status: 'scheduled' | 'postponed';
        readonly clashes: readonly string[];
      };
    }
  | { readonly ok: false; readonly code: string };

/** A whole number written in a field; undefined (so the command refuses it) when it is not. */
function numberOf(text: string | undefined): number | undefined {
  const trimmed = westernDigits(text ?? '').trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : undefined;
}

export async function runGameAction(
  action: GameAction,
  fields: GameFields,
  context: CommandContext,
  deps: CommandDeps<TrackerTx>,
): Promise<GameActionResult> {
  const base = { gameId: fields['gameId'], version: numberOf(fields['version']) };
  if (action === 'putBack') {
    // A game called off put back (step 2.158, S-51, S-75), with why from the fixed list.
    const back = await putGameBack(context, { ...base, reason: fields['reason'] }, deps);
    if (back.ok) {
      const { status, clashes } = back.value;
      return { ok: true, putBack: { status, clashes: clashes.map((c) => c.id) } };
    }
    return { ok: false, code: await calledOffSince(back.error.code, fields, context, deps) };
  }
  const result = await (async () => {
    switch (action) {
      case 'final':
        return recordFinalScore(
          context,
          {
            ...base,
            homeScore: numberOf(fields['homeScore']),
            awayScore: numberOf(fields['awayScore']),
            // How many overtimes (step 2.56, S-86): "No overtime" (empty) is a count of 0,
            // kept as known, as a game the tracker ended in regulation is.
            overtimePeriods:
              (fields['overtime'] ?? '').trim() === '' ? 0 : numberOf(fields['overtime']),
          },
          deps,
        );
      case 'forfeit':
        return recordForfeit(
          context,
          { ...base, forfeitingTeamId: fields['forfeitingTeamId'] },
          deps,
        );
      case 'postpone':
        return postponeGame(context, base, deps);
      case 'cancel':
        return cancelGame(context, base, deps);
    }
  })();
  if (result.ok) return { ok: true };
  const code = result.error.code;
  if (
    action === 'final' &&
    (code === 'changed-since-read' || code === 'game-already-decided') &&
    (await isFinalWith(fields, context, deps))
  ) {
    return { ok: true };
  }
  // A score typed for a game postponed or cancelled since the page was drawn (step 2.158):
  // said as that, not as "someone changed this game", so the person knows why.
  if (action === 'final' && code === 'changed-since-read') {
    const now = await statusNow(fields, context, deps);
    if (now === 'postponed') return { ok: false, code: 'game-postponed' };
    if (now === 'cancelled') return { ok: false, code: 'game-cancelled' };
  }
  if (action === 'final') return { ok: false, code };
  return { ok: false, code: await calledOffSince(code, fields, context, deps) };
}

/**
 * A forfeit, postponement, cancellation or put-back refused because someone else called the
 * game off meanwhile (step 2.158): said as that, so the person knows why nothing happened.
 */
async function calledOffSince(
  code: string,
  fields: GameFields,
  context: CommandContext,
  deps: CommandDeps<TrackerTx>,
): Promise<string> {
  if (code !== 'changed-since-read') return code;
  const now = await statusNow(fields, context, deps);
  if (now === 'cancelled') return 'game-now-cancelled';
  if (now === 'postponed') return 'game-now-postponed';
  return code;
}

/** The game's status as it is now, or undefined if it cannot be read. */
async function statusNow(
  fields: GameFields,
  context: CommandContext,
  deps: CommandDeps<TrackerTx>,
): Promise<string | undefined> {
  const read = await getBoxScoreSheet(context, { gameId: fields['gameId'] }, deps);
  return read.ok ? read.value.game.status : undefined;
}

/** Whether the game is final now with exactly the score these fields asked for. */
async function isFinalWith(
  fields: GameFields,
  context: CommandContext,
  deps: CommandDeps<TrackerTx>,
): Promise<boolean> {
  const [homeScore, awayScore] = [numberOf(fields['homeScore']), numberOf(fields['awayScore'])];
  if (homeScore === undefined || awayScore === undefined) return false;
  const read = await getBoxScoreSheet(context, { gameId: fields['gameId'] }, deps);
  return (
    read.ok &&
    read.value.game.status === 'final' &&
    read.value.game.homeScore === homeScore &&
    read.value.game.awayScore === awayScore
  );
}

/**
 * Whether a final score typed in the games list's two boxes is a tie the game's rules do not
 * allow (step 2.186): then nothing is asked, "Make this final?" never comes, and the command
 * answers at once, with what was typed kept. It cannot save such a tie, so its answer is the
 * real reason: the season archived, the game already final or cancelled, the page out of
 * date, or else that the season does not allow ties. When the game cannot be read here, the
 * question comes and the command itself refuses the tie after "Yes", as before.
 */
export async function tieAnsweredAtOnce(
  fields: GameFields,
  context: CommandContext,
  deps: CommandDeps<TrackerTx>,
): Promise<boolean> {
  const [homeScore, awayScore] = [numberOf(fields['homeScore']), numberOf(fields['awayScore'])];
  if (homeScore === undefined || homeScore !== awayScore) return false;
  const read = await getBoxScoreSheet(context, { gameId: fields['gameId'] }, deps);
  return read.ok && !read.value.allowTies;
}

/**
 * The games list's final score, by the step its form says (step 2.186): `'ask'` when the
 * question "Make this final?" comes first; else the command's answer, run through `once`
 * (a double tap runs it once). Only the question's "Yes" saves, except a tie the season
 * does not allow, which the command answers at once with its own reason.
 */
export async function finalScoreAnswer(
  fields: GameFields,
  context: CommandContext,
  deps: CommandDeps<TrackerTx>,
  once: (run: () => Promise<GameActionResult>) => Promise<GameActionResult> = (run) => run(),
): Promise<GameActionResult | 'ask'> {
  const confirmed = fields['step'] === 'confirm' && fields['confirmed'] === 'yes';
  if (!confirmed && !(await tieAnsweredAtOnce(fields, context, deps))) return 'ask';
  return once(() => runGameAction('final', fields, context, deps));
}
