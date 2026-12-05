// Shows an import for the preview and the result (P7 §4 "Also"): where it stands, the
// problems in plain words and what it will add or did add. The uploaded text is never
// returned, even while it is still being read (T-80).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { parseCreatedFixtures, parseFixtureReport } from './import-documents.ts';
import { importRounds } from './import-rounds.ts';
import { maySeeImport } from './policy.ts';
import { applyDraft, parseDraftDocument, type ScheduleState } from '../scheduling/index.ts';
import type { ImportStatus, ImportsTx } from './ports.ts';
import type { DraftFixture, RowProblem } from './read-fixtures.ts';

export type GetFixtureImportError = { readonly code: 'import-not-found' };

/** How many games the preview lists; the rest are counted. */
export const previewGameLimit = 100;

export type FixtureImportView = {
  readonly id: string;
  readonly seasonId: string;
  readonly status: ImportStatus;
  readonly fileName: string | null;
  readonly version: number;
  readonly appliedAt: string | null;
  readonly undoneAt: string | null;
  /** Why the whole file was refused, or null. */
  readonly fileProblem: string | null;
  readonly rowsRead: number;
  readonly columnsFound: readonly string[];
  readonly gameCount: number;
  readonly scoreCount: number;
  /** Of those, the scores the file marked as decided in overtime (step 2.144). */
  readonly overtimeCount: number;
  readonly games: readonly DraftFixture[];
  readonly problems: readonly RowProblem[];
  readonly omittedProblems: number;
  readonly problemsNote: string | null;
  readonly warnings: readonly RowProblem[];
  /** Once applied: scores recorded so far and still waiting for publication. */
  readonly scoresRecorded: number;
  readonly scoresWaiting: number;
  /**
   * While ready: the rounds the file names that the draft has not got, which applying adds
   * (step 2.237, S-265). Empty when the draft cannot be read (applying then refuses).
   */
  readonly roundsToAdd: readonly string[];
  /**
   * While ready: the rows (of all the file's games, not only those listed) whose game is
   * already in the schedule or its draft, on the same day between the same home and away
   * teams and not cancelled, said before anything is added (step 2.166).
   */
  readonly alreadyScheduled: readonly number[];
  /**
   * While ready: the rows whose game the schedule or its draft has on the same day with the
   * home and away teams the other way round, not cancelled: a likely repeat the admin keeps
   * or leaves out (step 2.326, S-351). A row already scheduled is not listed here too.
   */
  readonly likelyRepeats: readonly number[];
};

export const getFixtureImport = defineCommand({
  name: 'imports.get_fixture_import',
  permission: 'schedule.import',
  input: z.object({ importId: z.uuid() }),
  allowed: async (context, input, tx: ImportsTx) => {
    const found = await tx.imports.find(input.importId);
    return maySeeImport(context, tx, found?.seasonId ?? null);
  },
  run: async ({ input, tx }): Promise<Result<FixtureImportView, GetFixtureImportError>> => {
    const found = await tx.imports.find(input.importId);
    if (found === undefined || found.kind !== 'fixtures' || found.seasonId === null) {
      return fail({ code: 'import-not-found' });
    }
    const report = parseFixtureReport(found.report);
    const created = parseCreatedFixtures(found.created);
    const state =
      found.status === 'ready' && report !== undefined
        ? await draftState(tx, found.seasonId)
        : undefined;
    const fixtures = report?.fixtures ?? [];
    return ok({
      id: found.id,
      seasonId: found.seasonId,
      status: found.status,
      fileName: found.fileName,
      version: found.version,
      appliedAt: found.appliedAt,
      undoneAt: found.undoneAt,
      fileProblem: report?.fileProblem ?? null,
      rowsRead: report?.rowsRead ?? 0,
      columnsFound: report?.columnsFound ?? [],
      gameCount: report?.fixtures.length ?? 0,
      scoreCount: report?.fixtures.filter((f) => f.finalScore !== null).length ?? 0,
      overtimeCount:
        report?.fixtures.filter((f) => f.finalScore?.overtimePeriods !== undefined).length ?? 0,
      games: report?.fixtures.slice(0, previewGameLimit) ?? [],
      problems: report?.problems ?? [],
      omittedProblems: report?.omittedProblems ?? 0,
      problemsNote: report?.problemsNote ?? null,
      warnings: report?.warnings ?? [],
      scoresRecorded: created?.scores.filter((s) => s.recorded).length ?? 0,
      scoresWaiting: created?.scores.filter((s) => !s.recorded).length ?? 0,
      roundsToAdd: state === undefined ? [] : newRounds(state, fixtures),
      alreadyScheduled: state === undefined ? [] : alreadyScheduled(state, fixtures, false),
      likelyRepeats: state === undefined ? [] : likelyRepeats(state, fixtures),
    });
  },
});

/** The season's draft replayed on its published schedule, or undefined if it cannot be read. */
async function draftState(tx: ImportsTx, seasonId: string): Promise<ScheduleState | undefined> {
  const draft = await tx.scheduling.findDraft(seasonId);
  const document = draft === undefined ? { changes: [] } : parseDraftDocument(draft.changes);
  if (document === undefined) return undefined;
  const published = await tx.scheduling.loadSchedule(seasonId);
  return applyDraft(published, document.changes, []).state;
}

/** The rounds the file names that the season's draft (or published schedule) has not got. */
function newRounds(state: ScheduleState, fixtures: readonly DraftFixture[]): readonly string[] {
  if (!fixtures.some((f) => f.round !== null)) return [];
  return importRounds(state.rounds, fixtures).added.map((r) => r.label);
}

/**
 * The rows whose game the schedule has already: same day, same home and away teams; with
 * `swapped`, the same day with the sides the other way round.
 */
function alreadyScheduled(
  state: ScheduleState,
  fixtures: readonly DraftFixture[],
  swapped: boolean,
): readonly number[] {
  const key = (date: string, home: string, away: string) => `${date} ${home} ${away}`;
  const there = new Set(
    state.games
      .filter((g) => g.status !== 'cancelled')
      .map((g) => key(g.date, g.homeTeamId, g.awayTeamId)),
  );
  return fixtures
    .filter((f) =>
      there.has(
        swapped ? key(f.date, f.awayTeamId, f.homeTeamId) : key(f.date, f.homeTeamId, f.awayTeamId),
      ),
    )
    .map((f) => f.rowNumber);
}

/** The rows whose game the schedule has with the sides swapped, and not as they are. */
function likelyRepeats(state: ScheduleState, fixtures: readonly DraftFixture[]): readonly number[] {
  const same = new Set(alreadyScheduled(state, fixtures, false));
  return alreadyScheduled(state, fixtures, true).filter((row) => !same.has(row));
}
