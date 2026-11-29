// What the worker does for `exports.build` (T7 §2, step 2.132, O-9): reads every team,
// person, roster, game, statistic, standing and setting of the export's league, writes one
// spreadsheet file of each, puts them in one zip file and marks the export ready for 24
// hours (T-86). What it reads is exactly what the league's admin sees on the admin screens,
// children's records included and nothing hidden from the admin (S-142); what is in the
// bin is left out (S-143). Run twice it makes one export (T-137): only an export still
// `preparing` is built, and it is saved only at the version it was read at. The worker
// acts for nobody (T-226), so this is a function the worker calls inside its transaction
// for the job's league, not a command. Each run first marks the league's exports past their
// 24 hours expired, which empties their files (T-558).
import { csvText } from './csv-file.ts';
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

export type BuildExportResult = 'built' | 'too-large' | 'nothing-to-do';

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
  // T-558: every run also empties the files of this league's exports past their 24 hours;
  // the rows stay, marked expired. One saved by another run meanwhile is left as it is.
  for (const old of await tx.exports.listExpired(now)) {
    await tx.exports.save(old.id, { status: 'expired' }, old.version);
  }
  const found = await tx.exports.find(exportId);
  if (found === undefined || found.status !== 'preparing') return 'nothing-to-do';
  const file = await exportZip(tx, now);
  if (file.length > maxExportBytes) {
    await tx.exports.save(found.id, { status: 'failed' }, found.version);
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
  return saved === undefined ? 'nothing-to-do' : 'built';
}
