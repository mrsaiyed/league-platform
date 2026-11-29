// The words of the source export reader (step 2.78): each problem in plain words, and the
// report as lines for the person running it (T-187: the words live here, not in the
// script). Names and values come from the export and are only printed, never saved.
import { sourceExportLimits, type SourceReadResult } from './source-export-types.ts';

/** A value copied from the export into a sentence: control characters out, kept short. */
export function echoValue(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const clean = (text ?? 'nothing').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  return clean.length > 40 ? `${clean.slice(0, 40)}...` : clean;
}

export const sourceWords = {
  tooLarge: (where: string, bytes: number, limit: number) =>
    `${where} is too large (${Math.ceil(bytes / 1_000_000)} MB; the reader takes up to ${Math.floor(limit / 1_000_000)} MB). Nothing was read from it.`,
  notJson: (where: string) =>
    `${where} is not valid JSON, so it was not read. the source database's export tool writes each table as a JSON list of rows.`,
  csvFound: (where: string, csv: string) =>
    `${where} is missing, and ${csv} is there instead. The reader takes JSON files only (a list of rows per table), so the CSV was not read.`,
  notAList: (where: string) =>
    `${where} should hold a list of rows, one object for each row, and it does not.`,
  singleShape: (where: string) =>
    `${where} should be an object with a "tables" part that holds one list of rows per table, and it is not.`,
  missingFile: (where: string, why: string) => `${where} is missing. ${why}`,
  emptyTable: (where: string, why: string) => `${where} has no rows. ${why}`,
  missingColumns: (where: string, columns: readonly string[]) =>
    `${where} has no ${columns.map((c) => `"${c}"`).join(', ')} column${columns.length === 1 ? '' : 's'}, which the reader needs. Nothing was read from it. Was it exported with all its columns?`,
  rowNotObject: (where: string) => `${where} has a row that is not an object, so it was left out.`,
  badValue: (where: string, column: string, expect: string, value: unknown) =>
    `${where}: "${column}" should be ${expect} but is "${echoValue(value)}". The row was left out.`,
  missingValue: (where: string, column: string) =>
    `${where}: "${column}" is empty and should not be. The row was left out.`,
  duplicate: (where: string, what: string, first: number) =>
    `${where}: ${what} appears twice (first at row ${first}). The second one was left out.`,
  dangling: (where: string, column: string, target: string, value: unknown) =>
    `${where}: "${column}" points at a ${target} that is not in the export ("${echoValue(value)}"). The row was left out.`,
  otherSeason: (where: string, what: string) =>
    `${where}: ${what} belong to different seasons. The row was left out.`,
  sameTeam: (where: string) =>
    `${where}: the home and the away team are the same team. The row was left out.`,
  oneScore: (where: string) =>
    `${where}: only one of the two scores is filled in. The row was left out.`,
  forfeitNotInGame: (where: string) =>
    `${where}: the forfeiting team is neither the home nor the away team. The row was left out.`,
  badStatus: (where: string, value: unknown) =>
    `${where}: the status "${echoValue(value)}" is not one the source uses (scheduled, live, halftime, final or none). The row was left out.`,
  statusNotFinal: (where: string, status: string) =>
    `${where}: it has scores but its status is "${status}". It is read as final, as every scored game is.`,
  noTeam: (name: string, season: string) =>
    `${name} (season ${season}) is registered but is on no team. Listed, not dropped.`,
  awardNoPlayer: (season: string, week: number, field: string, name: string) =>
    `Awards, season ${season}, week ${week}, ${field}: "${echoValue(name)}" matches no player or team of that season. Left for stage 3, where awards are placed by hand.`,
  tableNotRead: (table: string) => `${table} was not read, so what depends on it was not checked.`,
  waitingLabel: {
    awards: 'awards',
    sponsors: 'sponsors',
    media_items: 'media items',
    media_slots: 'media slots',
    game_logs: 'play-by-play logs',
    content_blocks: 'site content and settings',
  } as Readonly<Record<string, string>>,
} as const;

/** The report, line by line. */
export function describeSourceRead(result: SourceReadResult): string[] {
  const lines: string[] = [];
  if (result.data === null) {
    lines.push('The export could not be read. Nothing was changed anywhere.');
  } else if (result.clean) {
    lines.push('The export was read in full. Nothing was changed anywhere.');
  } else {
    lines.push('The export was read, with the problems below. Nothing was changed anywhere.');
  }
  const counts = Object.entries(result.counts);
  if (counts.length > 0) {
    lines.push('', 'Read:');
    for (const [table, rows] of counts) lines.push(`  ${table}: ${rows}`);
  }
  if (result.waiting.length > 0) {
    lines.push('', 'Waiting for stage 3 (read and counted, not brought over yet):');
    for (const w of result.waiting) lines.push(`  ${w.label}: ${w.rows} (${w.table})`);
  }
  const groups = [
    ['Problems that stop the transfer', result.problems.filter((p) => p.level === 'file')],
    ['Rows left out', result.problems.filter((p) => p.level === 'row')],
    ['Worth a look', result.problems.filter((p) => p.level === 'note')],
  ] as const;
  for (const [title, list] of groups) {
    if (list.length === 0) continue;
    lines.push('', `${title} (${list.length}):`);
    for (const p of list.slice(0, sourceExportLimits.maxProblemsListed)) {
      lines.push(`  ${p.message}`);
    }
    if (list.length > sourceExportLimits.maxProblemsListed) {
      lines.push(`  ...and ${list.length - sourceExportLimits.maxProblemsListed} more.`);
    }
  }
  return lines;
}
