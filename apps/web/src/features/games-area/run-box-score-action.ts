// One change from the box score grid: save the sheet, or reopen a final game to correct
// it (S-7), by the door the page offered (reopen-view.ts), or put a reopened box score
// back as the reopen kept it (step 2.229, T-366). The form's words become a games command's input, and the command runs with
// the context the server worked out from the session (T-23). The sheet is read again
// first, so the grid is read against the players and columns the game has now.
//
// A refusal says which boxes are wrong and the score the sheet came to (step 2.155), so
// the grid marks them and keeps what was typed. A sheet sent twice (a double tap) is
// known as the same request before it gets here (server/same-request.ts, record 067).
import {
  getBoxScoreSheet,
  putSheetBack,
  readSheetPutBackOffer,
  reopenGame,
  reopenOwnResult,
  reopenTrackedGame,
  setBoxScore,
  type CommandContext,
  type CommandDeps,
  type TrackerTx,
} from '@srleagues/core';
import {
  readBoxScoreForm,
  scoresDrawnField,
  wrongBoxScoreFields,
  type BoxScoreFields,
} from './box-score-form.ts';
import { scoreFields } from './score-fields.ts';

export const boxScoreActions = ['save', 'reopen', 'put-back'] as const;
export type BoxScoreAction = (typeof boxScoreActions)[number];

export function isBoxScoreAction(value: unknown): value is BoxScoreAction {
  return boxScoreActions.some((a) => a === value);
}

export type BoxScoreActionResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: string;
      /** The fields to mark, in screen order. */
      readonly wrong?: readonly string[];
      /** The score the sheet came to, when it was read. */
      readonly scores?: { readonly home: number; readonly away: number };
    };

const versionOf = (text: string | undefined): number | undefined =>
  /^\d+$/.test((text ?? '').trim()) ? Number(text) : undefined;

export async function runBoxScoreAction(
  action: BoxScoreAction,
  fields: BoxScoreFields,
  context: CommandContext,
  deps: CommandDeps<TrackerTx>,
): Promise<BoxScoreActionResult> {
  const gameId = fields['gameId'];
  const version = versionOf(fields['version']);
  if (action === 'put-back') {
    // With the version seen (T-46): a double tap or an old page is refused, never written
    // twice. Its one typed field is the reason, so input it refuses is the reason.
    const back = await putSheetBack(context, { gameId, version, reason: fields['reason'] }, deps);
    if (back.ok) return { ok: true };
    if (back.error.code === 'invalid-input') return { ok: false, code: 'put-back-reason' };
    // A page drawn before something newer was saved carries an old version: said as what
    // happened (something newer saved, the game reopened), not only "someone changed it",
    // when the put back is no longer offered at all.
    if (back.error.code === 'changed-since-read') {
      const now = await readSheetPutBackOffer(context, { gameId }, deps);
      if (now.ok && !now.value.offered) return { ok: false, code: now.value.code };
    }
    return { ok: false, code: back.error.code };
  }
  if (action === 'reopen') {
    // A game its tracker ended is reopened through the tracker's own door (step 2.120),
    // which also lets the scorekeeper who ended it do so within the league's minutes; the
    // form's request id, made once when the form was drawn, makes a second send of it
    // the same reopen. Any other decided game through the admin's door (S-7).
    const reopened =
      fields['door'] === 'tracked'
        ? await reopenTrackedGame(
            context,
            {
              gameId: gameId?.toLowerCase(),
              requestId: fields['requestId'],
              reason: fields['reason'],
            },
            deps,
          )
        : fields['door'] === 'own'
          ? // A result they recorded by hand, within the league's minutes (step 2.177, S-52).
            await reopenOwnResult(context, { gameId, version, reason: fields['reason'] }, deps)
          : await reopenGame(context, { gameId, version, reason: fields['reason'] }, deps);
    if (reopened.ok) return { ok: true };
    // The admin's door sent twice (a double tap on "Reopen to correct"): the first reopened
    // it, the second is refused as changed or not decided. The game is already where this
    // tap asked it to be, so carry on as if it had done it (step 2.154).
    if (
      (reopened.error.code === 'changed-since-read' ||
        reopened.error.code === 'game-not-decided') &&
      version !== undefined
    ) {
      const now = await getBoxScoreSheet(context, { gameId }, deps);
      const status = now.ok ? now.value.game.status : '';
      if (now.ok && now.value.game.version > version && ['scheduled', 'live'].includes(status)) {
        return { ok: true };
      }
    }
    // The reopen form's one typed field is the reason, so input it refuses is the reason
    // missing or too long: say that, not the grid's message about numbers.
    const code = reopened.error.code === 'invalid-input' ? 'reopen-reason' : reopened.error.code;
    return { ok: false, code };
  }
  const sheet = await getBoxScoreSheet(context, { gameId }, deps);
  if (!sheet.ok) return { ok: false, code: sheet.error.code };
  // A sheet typed on a page drawn before the game was postponed or cancelled (step 2.158):
  // said as that, not as "someone changed this game"; the grid keeps what was typed.
  const now = sheet.value.game.status;
  if (now === 'postponed') return { ok: false, code: 'game-postponed' };
  if (now === 'cancelled') return { ok: false, code: 'game-cancelled' };
  const input = readBoxScoreForm(sheet.value, fields);
  if (input === undefined) {
    return { ok: false, code: 'invalid-input', wrong: wrongBoxScoreFields(sheet.value, fields) };
  }
  const scores = { home: input.homeScore, away: input.awayScore };
  // A score box drawn with a number, sent empty (cleared by mistake): asked once, with what
  // was typed kept and the total it would save. The page drawn again has the box empty, so
  // the same save then keeps it (step 2.186, S-206). Scripts on or off alike. Only for a
  // sheet that would otherwise be saved: a game locked, or a page out of date, gets the
  // command's own answer.
  const open = sheet.value.locked === null && sheet.value.game.version === version;
  const drawn = (fields[scoresDrawnField] ?? '').split(' ');
  const emptied = scoreFields.filter(
    (field) => open && (fields[field] ?? '').trim() === '' && drawn.includes(field),
  );
  if (emptied.length > 0) return { ok: false, code: 'score-emptied', wrong: emptied, scores };
  const saved = await setBoxScore(context, { gameId, version, ...input }, deps);
  if (saved.ok) return { ok: true };
  const code = saved.error.code;
  // A tie is the two scores: both are marked, and the sentence names the score.
  return code === 'tie-not-allowed'
    ? {
        ok: false,
        code,
        wrong: ['awayScore', 'homeScore'],
        scores,
      }
    : { ok: false, code };
}
