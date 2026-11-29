// One spreadsheet file (CSV, RFC 4180) of an export (step 2.132). A cell a spreadsheet
// could read as a formula (one that starts with =, +, -, @, a tab or a carriage return,
// spaces before a sign, or a full-width ＝, ＋, －, ＠) is
// written with a ' in front, so it opens as the text it is and runs nothing. A cell
// holding a comma, a quote or a line break is quoted, its quotes doubled. Lines end in
// CRLF, and the file starts with a byte order mark so a spreadsheet reads it as UTF-8
// (T-556).
import type { ExportCell } from './ports.ts';

// Spaces first, then a sign, too, and the full-width signs (＝＋－＠), which a spreadsheet
// trimming spaces or folding wide forms could also run (S-144).
const formulaStart = /^[ ]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r]/;
const needsQuotes = /[",\r\n]/;

/** A cell as the file writes it. */
export function csvCell(value: ExportCell): string {
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  // A number is written by the program, never typed: -3 is a number, not a formula.
  const text = typeof value === 'number' ? String(value) : value;
  const safe = typeof value === 'string' && formulaStart.test(text) ? `'${text}` : text;
  return needsQuotes.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The whole file's text: the header row, then one line per row. */
export function csvText(
  columns: readonly string[],
  rows: readonly (readonly ExportCell[])[],
): string {
  const lines = [columns, ...rows].map((cells) => cells.map(csvCell).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}
