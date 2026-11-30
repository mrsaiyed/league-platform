// What the worker does for `exports.build` (T7 §2, step 2.132, O-9): reads every team,
// person, roster, game, statistic, standing and setting of the export's league, writes one
// spreadsheet file of each, puts them in one zip file and marks the export ready for 24
// hours (T-86). What it reads is exactly what the league's admin sees on the admin screens,
// children's records included and nothing hidden from the admin (S-142); what is in the
// bin is left out (S-143). Run twice it makes one export (T-137): only an export still
// `preparing` is built, and it is saved only at the version it was read at. The worker
// acts for nobody (T-226), so this is a function the worker calls inside its transaction
// for the job's league, not a command. Each run first marks the league's exports past their
// 24 hours expired, which empties their files (T-558). An export that moved on while it was
// built (an erasure, T-563) is not saved: the run throws and the queue tries again. A run
// first takes the league's export lock, which an erasure takes too (T-563).
import { csvText } from './csv-file.ts';
import { expirePastExports } from './expire-past-exports.ts';
import {
  exportColumns,
  exportKinds,
  type ExportCell,
  type ExportKind,
  type ExportsTx,
} from './ports.ts';
import { zipFile, type ZipEntry } from './zip-file.ts';

/** The job type that builds an export (T7 §2); its ids are `{ exportId }`. */
export const exportsBuildJob = 'exports.build';

/** How long an export's link works once it is ready (T-86). */
export const exportKeepHours = 24;

/** The largest zip an export keeps (the table's own limit, 0036). */
export const maxExportBytes = 64 * 1024 * 1024;

/**
 * What a build came to: built, too large (marked failed), already done (`nothing-to-do`),
 * or no such export in the job's league (`not-found`, which the worker logs, S-144).
 */
export type BuildExportResult = 'built' | 'too-large' | 'nothing-to-do' | 'not-found';

/** One kind's file: its columns and rows, statistics with a column per statistic. */
async function tableOf(
  tx: ExportsTx,
  kind: ExportKind,
): Promise<{ readonly columns: readonly string[]; readonly rows: ExportCell[][] }> {
  if (kind === 'statistics') {
    const found = await tx.exports.statistics();
    const keys = [...new Set(found.flatMap((s) => Object.keys(s.stats)))].sort();
    const fixed = exportColumns.statistics;
    return {
      columns: [...fixed, ...keys],
      rows: found.map((s) => [
        ...fixed.map((c) => s.row[c]),
        ...keys.map((k) => s.stats[k] ?? null),
      ]),
    };
  }
  const columns: readonly string[] = exportColumns[kind];
  const found: readonly Readonly<Record<string, ExportCell>>[] = await tx.exports[kind]();
  return { columns, rows: found.map((row) => columns.map((c) => row[c] ?? null)) };
}

/** The zip of every kind's file, as the job builds it; also used by tests. */
export async function exportZip(tx: ExportsTx, at: Date): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [];
  for (const kind of exportKinds) {
    const { columns, rows } = await tableOf(tx, kind);
    entries.push({ name: `${kind}.csv`, bytes: encoder.encode(csvText(columns, rows)) });
  }
  return zipFile(entries, at);
}

export async function buildLeagueExport(
  tx: ExportsTx,
  exportId: string,
  now: Date,
): Promise<BuildExportResult> {
  // T-563: first, before anything is read, so an erasure of a person of the league is
  // either wholly before this build (it reads them emptied) or wholly after (it empties
  // the file this build saves).
  await tx.exports.lockForBuild();
  await expirePastExports(tx, now);
  const found = await tx.exports.find(exportId);
  if (found === undefined) return 'not-found';
  if (found.status !== 'preparing') return 'nothing-to-do';
  const file = await exportZip(tx, now);
  if (file.length > maxExportBytes) {
    // S-144: the page says why, and asking again fails the same way until the league is smaller.
    const failed = await tx.exports.save(
      found.id,
      { status: 'failed', failure: 'too-large' },
      found.version,
    );
    if (failed === undefined) throw new ExportChangedWhileBuildingError();
    return 'too-large';
  }
  const saved = await tx.exports.save(
    found.id,
    {
      status: 'ready',
      fileName: `export-${now.toISOString().slice(0, 10)}.zip`,
      file,
      readyAt: now,
      expiresAt: new Date(now.getTime() + exportKeepHours * 60 * 60 * 1000),
    },
    found.version,
  );
  // T-563: the export moved on while it was built (a person of the league was erased, so
  // what was read may hold them): nothing is saved, and the queue tries again on what the
  // league holds now.
  if (saved === undefined) throw new ExportChangedWhileBuildingError();
  return 'built';
}

/** The export changed while it was built (T-563): trying again builds it from what is there now. */
export class ExportChangedWhileBuildingError extends Error {
  readonly code = 'export_changed';
  readonly retryable = true;
  constructor() {
    super('The export changed while it was built.');
    this.name = 'ExportChangedWhileBuildingError';
  }
}
