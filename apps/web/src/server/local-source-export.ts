// LOCAL_SOURCE_EXPORT (step 2.260): the export file (or folder) on this computer, read at
// start by the source export reader itself (readSourceExport, step 2.78), with the same
// size limits `npm run transfer:source` keeps. Local work and tests only; made-up data's
// choice, never a setting of the product. The founder's computer is Windows, so a Windows
// path (C:\Users\...\export.json), quoted as PowerShell's "Copy as path" gives it or not,
// is taken there; on Linux or macOS such a path is refused with a plain sentence.
import fs from 'node:fs';
import path from 'node:path';
import {
  describeSourceRead,
  readSourceExport,
  sourceExportLimits,
  type SourceData,
  type SourceExportInput,
} from '@srleagues/core';

export type LocalSourceExport =
  | {
      readonly ok: true;
      /** The full path read. */
      readonly from: string;
      /**
       * Where the transfer's report is written at start (step 2.301): beside the export file,
       * or inside the export's folder, so it stays with the export, outside the project.
       */
      readonly reportFile: string;
      readonly data: SourceData;
      readonly waiting: readonly { readonly table: string; readonly rows: number }[];
    }
  | { readonly ok: false; readonly sentence: string };

/** The name of the transfer's report file, written beside the export at each start. */
export const transferReportName = 'transfer-report.txt';

const windowsPath = /^[A-Za-z]:[\\/]/;

/** The path the setting names, made whole for the computer the app runs on. */
export function exportPathFrom(
  value: string,
  platform: NodeJS.Platform = process.platform,
):
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly sentence: string } {
  const bare = value.trim().replace(/^(["'])(.*)\1$/, '$2');
  // A quote mark left over (one at an end only, or one inside) is a slip in pasting,
  // never part of a Windows path: say so, rather than look for a file of that name.
  if (bare.includes('"') || /^'|'$/.test(bare)) {
    return {
      ok: false,
      sentence: `LOCAL_SOURCE_EXPORT has a quote mark at one end but not the other (${value.trim()}): write the path with a quote mark at both ends, or none, then start the app again.`,
    };
  }
  if (platform === 'win32') return { ok: true, path: path.win32.resolve(bare) };
  if (windowsPath.test(bare)) {
    return {
      ok: false,
      sentence: `LOCAL_SOURCE_EXPORT is a Windows path, but this app runs on ${platform}: give the path as this computer writes it, for example /home/you/export.json.`,
    };
  }
  return { ok: true, path: path.resolve(bare) };
}

/** The file's text, or only its size when it is over the limit (as the script reads it). */
function take(file: string, limit: number): string | { readonly tooLargeBytes: number } {
  const size = fs.statSync(file).size;
  return size > limit ? { tooLargeBytes: size } : fs.readFileSync(file, 'utf8');
}

/** The export's files, as scripts/transfer-source-export.mjs hands them to the reader. */
function inputFrom(from: string): SourceExportInput {
  if (!fs.statSync(from).isDirectory()) {
    return {
      form: 'single',
      name: path.basename(from),
      file: take(from, sourceExportLimits.maxSingleFileBytes),
    };
  }
  const names = fs
    .readdirSync(from)
    .filter((name) => /\.(json|csv)$/.test(name) && fs.statSync(path.join(from, name)).isFile());
  const total = names.reduce((sum, name) => sum + fs.statSync(path.join(from, name)).size, 0);
  const files: Record<string, string | { readonly tooLargeBytes: number }> = {};
  for (const name of names) {
    files[name] =
      total > sourceExportLimits.maxFolderBytes
        ? { tooLargeBytes: fs.statSync(path.join(from, name)).size }
        : take(path.join(from, name), sourceExportLimits.maxFileBytes);
  }
  return { form: 'folder', files };
}

/** Reads the export LOCAL_SOURCE_EXPORT names; a plain sentence when it cannot be used. */
export function readLocalSourceExport(
  value: string,
  platform: NodeJS.Platform = process.platform,
): LocalSourceExport {
  const where = exportPathFrom(value, platform);
  if (!where.ok) return where;
  const from = where.path;
  if (!fs.existsSync(from)) {
    return {
      ok: false,
      sentence: `LOCAL_SOURCE_EXPORT names ${from}, and there is nothing there: check the path, then start the app again.`,
    };
  }
  const read = readSourceExport(inputFrom(from));
  if (read.data === null || read.problems.some((problem) => problem.level === 'file')) {
    return {
      ok: false,
      sentence: `the export at ${from} could not be read, so nothing was brought in: ${describeSourceRead(read).join(' ')}`,
    };
  }
  const folder = fs.statSync(from).isDirectory() ? from : path.dirname(from);
  return {
    ok: true,
    from,
    reportFile: path.join(folder, transferReportName),
    data: read.data,
    waiting: read.waiting.map((w) => ({ table: w.table, rows: w.rows })),
  };
}
