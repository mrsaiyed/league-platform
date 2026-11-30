// One spreadsheet file (CSV, RFC 4180) of an export (step 2.132). A cell a spreadsheet
// could read as a formula (one that starts with =, +, -, @, a tab or a carriage return,
// any spacing or invisible character before a sign, or a full-width ＝, ＋, －, ＠ or
// small-form ﹦, ﹢, ﹣, ﹫) is
// written with a ' in front, so it opens as the text it is and runs nothing. A cell
// holding a comma, a quote or a line break is quoted, its quotes doubled. Lines end in
// CRLF, and the file starts with a byte order mark so a spreadsheet reads it as UTF-8
// (T-556).
import type { ExportCell } from './ports.ts';

// Spacing first, then a sign, too: any white space (spaces, tabs, line breaks, the
// no-break U+00A0, the ideographic U+3000, the byte order mark U+FEFF and the rest of
// \s) and the invisible zero-width U+200B to U+200D and word joiner U+2060, in any mix;
// and the full-width (＝＋－＠) and small-form (﹦﹢﹣﹫) signs, which a spreadsheet
// trimming spaces or folding wide forms could also run (S-144, T-566). | and % stay as
// they are: not formula starters in the spreadsheet programs we target (T-566).
const formulaStart =
  /^[\s\u200B-\u200D\u2060]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20\uFE66\uFE62\uFE63\uFE6B]|^[\t\r]/;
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
