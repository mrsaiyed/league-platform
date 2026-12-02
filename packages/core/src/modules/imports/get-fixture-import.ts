// Shows an import for the preview and the result (P7 §4 "Also"): where it stands, the
// problems in plain words and what it will add or did add. The uploaded text is never
// returned, even while it is still being read (T-80).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { parseCreatedFixtures, parseFixtureReport } from './import-documents.ts';
import { importRounds } from './import-rounds.ts';
import { maySeeImport } from './policy.ts';
import { applyDraft, parseDraftDocument } from '../scheduling/index.ts';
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
    const roundsToAdd =
      found.status === 'ready' && report !== undefined
        ? await newRounds(tx, found.seasonId, report.fixtures)
        : [];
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
      roundsToAdd,
    });
  },
});

/** The rounds the file names that the season's draft (or published schedule) has not got. */
async function newRounds(
  tx: ImportsTx,
  seasonId: string,
  fixtures: readonly DraftFixture[],
): Promise<readonly string[]> {
  if (!fixtures.some((f) => f.round !== null)) return [];
  const draft = await tx.scheduling.findDraft(seasonId);
  const document = draft === undefined ? { changes: [] } : parseDraftDocument(draft.changes);
  if (document === undefined) return [];
  const published = await tx.scheduling.loadSchedule(seasonId);
  const state = applyDraft(published, document.changes, []).state;
  return importRounds(state.rounds, fixtures).added.map((r) => r.label);
}
