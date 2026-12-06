// A tracked game's "edit box score" grid saved (step 2.65, T6 §8, T-122): the form read
// against the grid as it was drawn (the read's `sequence` handed back) and the command run;
// the sentences said after the save are the plays the command wrote to the log. A
// refusal names the box it is about when it is about one.
import {
  correctTrackedBoxScore,
  getBoxScoreSheet,
  readTrackedBoxScore,
  type CommandContext,
  type CommandDeps,
  type GridPlay,
  type TrackerTx,
} from '@srleagues/core';
import type { TypedFields } from './form-state.ts';
import {
  readTrackedGrid,
  trackedGridColumns,
  trackedGridField,
  winnerChangeOf,
  winnerChangeToken,
  type GridScore,
  type TrackedGridCount,
} from './tracked-grid.ts';

export type TrackedGridResult =
  | { readonly ok: true; readonly plays: readonly GridPlay[] }
  | {
      readonly ok: false;
      /** A key's last part under `admin.boxScore.tracked.refused.` (trackedGridProblemKey). */
      readonly code: string;
      readonly wrong?: readonly string[];
      /** `winner-changes`: the result now and the one this save gives (S-354). */
      readonly change?: {
        readonly before: GridScore;
        readonly after: GridScore;
        readonly homeTeamId: string;
        readonly awayTeamId: string;
      };
    };

const sequenceOf = (text: string | undefined): number | undefined =>
  /^\d{1,15}$/.test((text ?? '').trim()) ? Number(text) : undefined;

/** A refusal about one player: their first box, or the box of the count it names. */
const about = (code: string, personId: string, stat: TrackedGridCount = 'fg1') => ({
  ok: false as const,
  code,
  wrong: [trackedGridField(personId, stat)],
});

export async function runTrackedGridAction(
  fields: TypedFields,
  context: CommandContext,
  deps: CommandDeps<TrackerTx>,
): Promise<TrackedGridResult> {
  const gameId = (fields['gameId'] ?? '').toLowerCase();
  const sequence = sequenceOf(fields['sequence']);
  const read = await readTrackedBoxScore(context, { gameId }, deps);
  const sheet = await getBoxScoreSheet(context, { gameId }, deps);
  if (!read.ok || !sheet.ok || !read.value.correctable) return { ok: false, code: 'gone' };
  if (sequence === undefined || sequence !== read.value.sequence) {
    return { ok: false, code: 'changed-since-read' };
  }
  const typed = readTrackedGrid(read.value, trackedGridColumns(sheet.value.statKeys), fields);
  if (!typed.ok) {
    return {
      ok: false,
      code: typed.code === 'invalid-input' ? 'cell' : typed.code,
      wrong: typed.wrong,
    };
  }
  // A save that changes who won asks first, naming both results; "Save it anyway" sends
  // back the token of that very change (step 2.327, S-354).
  const { game } = sheet.value;
  const change =
    game.homeScore === null || game.awayScore === null
      ? undefined
      : winnerChangeOf(
          { homeTeamId: game.homeTeamId, homeScore: game.homeScore, awayScore: game.awayScore },
          read.value,
          typed.lines,
        );
  if (change !== undefined && fields['winnerChange'] !== winnerChangeToken(change)) {
    const teams = { homeTeamId: game.homeTeamId, awayTeamId: game.awayTeamId };
    return { ok: false, code: 'winner-changes', change: { ...change, ...teams } };
  }
  // The period the new plays land in (T-1066): empty is each play's own.
  const periodText = (fields['period'] ?? '').trim();
  const period = /^\d{1,2}$/.test(periodText) ? Number(periodText) : undefined;
  if (periodText !== '' && (period === undefined || period < 1)) {
    return { ok: false, code: 'period-not-played' };
  }
  const saved = await correctTrackedBoxScore(
    context,
    { gameId, sequence, lines: typed.lines, ...(period === undefined ? {} : { period }) },
    deps,
  );
  if (saved.ok) return { ok: true, plays: saved.value.written };
  const error = saved.error;
  if (
    error.code === 'changed-since-read' ||
    error.code === 'too-many-plays' ||
    error.code === 'period-not-played' ||
    error.code === 'side-kept-as-team'
  ) {
    return { ok: false, code: error.code };
  }
  if (error.code === 'rule' && error.problem === 'basket-not-in-plays') {
    return about('basket-not-in-plays', error.personId, error.stat);
  }
  if (error.code === 'rule') return about('engine', error.personId);
  if (error.code === 'player-not-on-team') return about(error.code, error.personId);
  if (error.code === 'statistic-not-kept') {
    return about(error.code, error.personId, 'turnovers');
  }
  return { ok: false, code: 'gone' };
}

/**
 * "End the game again" (step 2.65 fix round, T-407): the scoring screen's own End game
 * tap, sent through the grid's command with no lines, against the game as the page drew
 * it. No device is taken over: one that holds the game learns it at its next tap.
 */
export async function runEndAgainAction(
  fields: TypedFields,
  context: CommandContext,
  deps: CommandDeps<TrackerTx>,
): Promise<{ readonly ok: true } | { readonly ok: false; readonly code: string }> {
  const gameId = (fields['gameId'] ?? '').toLowerCase();
  const sequence = sequenceOf(fields['sequence']);
  const read = await readTrackedBoxScore(context, { gameId }, deps);
  if (!read.ok || !read.value.correctable) return { ok: false, code: 'gone' };
  if (sequence === undefined || sequence !== read.value.sequence) {
    return { ok: false, code: 'changed-since-read' };
  }
  const ended = await correctTrackedBoxScore(
    context,
    { gameId, sequence, lines: [], end: true },
    deps,
  );
  if (ended.ok) return { ok: true };
  const { code } = ended.error;
  return code === 'changed-since-read' || code === 'tie-not-allowed'
    ? { ok: false, code }
    : { ok: false, code: 'gone' };
}
