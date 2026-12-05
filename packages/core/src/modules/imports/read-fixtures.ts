// Reads a fixtures spreadsheet saved as CSV (step 2.10; P7 section 4 "Also"; T-80).
// Pure: it takes the text and the season's teams and venues, and returns draft games plus
// a plain-words problem for every row it could not use. It writes and keeps nothing.
import { splitCsv } from './csv-text.ts';
import {
  isAmbiguousDate,
  normalizeName,
  parseDate,
  parseTime,
  parseWholeNumber,
} from './fixture-values.ts';
import { maxOvertimePeriods } from '../games/index.ts';

export const fixtureFileLimits = {
  maxCharacters: 2_000_000,
  maxRows: 5_000,
  maxColumns: 40,
  maxCellCharacters: 300,
  maxProblemsListed: 200,
  maxEchoCharacters: 40,
  maxScore: 999,
  maxGameNumber: 1_000_000,
} as const;

export type SeasonTeam = { id: string; name: string; shortName?: string };
export type SeasonVenue = { id: string; name: string; courts?: readonly string[] };
export type SeasonNames = {
  teams: readonly SeasonTeam[];
  venues: readonly SeasonVenue[];
};

export type DraftFixture = {
  /** The spreadsheet row it came from (row 1 is the header). */
  rowNumber: number;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM, 24-hour; null when the file gives none
  homeTeamId: string;
  awayTeamId: string;
  venueId: string | null;
  court: string | null;
  round: string | null;
  gameNumber: number | null;
  outsideReference: string | null;
  /**
   * Present only when the row carries both final scores. `overtimePeriods` only when the
   * file marked the score as decided in overtime ("61-60 OT", "2OT"; step 2.144).
   */
  finalScore: { home: number; away: number; overtimePeriods?: number } | null;
};

export type RowProblem = { rowNumber: number; message: string };

export type FixtureReport = {
  /** Set when the whole file is unusable; then there are no drafts. */
  fileProblem: string | null;
  fixtures: DraftFixture[];
  problems: RowProblem[];
  /** How many further rows had problems beyond the ones listed. */
  omittedProblems: number;
  /** Plain-words note for the end of the problem list, or null. */
  problemsNote: string | null;
  /** Things worth a look that do not stop a row being used. */
  warnings: RowProblem[];
  rowsRead: number;
  /** Plain-words names of the columns the reader found, for the preview. */
  columnsFound: string[];
};

type Field =
  | 'date'
  | 'time'
  | 'home'
  | 'away'
  | 'venue'
  | 'court'
  | 'round'
  | 'gameNumber'
  | 'reference'
  | 'homeScore'
  | 'awayScore'
  | 'score';

const FIELD_LABELS: Record<Field, string> = {
  date: 'date',
  time: 'time',
  home: 'home team',
  away: 'away team',
  venue: 'venue',
  court: 'court',
  round: 'round',
  gameNumber: 'game number',
  reference: 'outside reference',
  homeScore: 'home score',
  awayScore: 'away score',
  score: 'score',
};

const HEADER_NAMES: Record<Field, readonly string[]> = {
  date: ['date', 'game date'],
  time: ['time', 'start', 'start time', 'tip off', 'tipoff'],
  home: ['home', 'home team', 'hometeam'],
  away: ['away', 'away team', 'visitor', 'visitors', 'visiting team', 'awayteam'],
  venue: ['venue', 'location', 'gym', 'site', 'facility'],
  court: ['court', 'field', 'court name', 'court number', 'court no'],
  round: ['round', 'week', 'matchday', 'game week'],
  gameNumber: ['game number', 'game no', 'game id', 'match number'],
  reference: [
    'outside reference',
    'reference',
    'external id',
    'external reference',
    'source id',
    'id',
  ],
  homeScore: ['home score', 'score home', 'home pts', 'home points', 'final home'],
  awayScore: ['away score', 'score away', 'away pts', 'away points', 'final away', 'visitor score'],
  // One column with both scores, home first: "61-60", "61-60 OT" (step 2.144).
  // "Result" is not a score name: league sheets use it for "W" or "Home win" (fix 1 of 2.144).
  score: ['score', 'final score'],
};

/**
 * A score cell's overtime mark, as leagues' own sheets write it after the score: "OT",
 * "2OT", "2 OT", "(OT)", "(2 OT)" (step 2.144). Brackets only as a pair. The score and its
 * mark are read by one anchored pattern, so "61 - 60 OT" and "61-60OT" read as 61-60.
 * Groups after the numbers: space, "(", count, gap, "OT", ")".
 */
const OVERTIME_MARK = String.raw`(?:(\s*)(\()?\s*(?:(\d{1,3})(\s*))?(OT)\s*(\))?)?`;
const BOTH_SCORES = new RegExp(String.raw`^(\d{1,9})\s*[-–—:]\s*(\d{1,9})${OVERTIME_MARK}$`, 'i');
const ONE_SCORE = new RegExp(String.raw`^(\d{1,9})${OVERTIME_MARK}$`, 'i');

function withOvertime(
  home: number,
  away: number,
  overtime: number | null,
): NonNullable<DraftFixture['finalScore']> {
  return overtime === null ? { home, away } : { home, away, overtimePeriods: overtime };
}

/**
 * A score cell read with its overtime mark (overtime null: none; 'bad': unreadable).
 * `spacedCount`: a number of overtimes set off from "OT" by a space outside brackets
 * ("6 1 OT"), which in a one-number cell cannot be told from a score with a space in it.
 */
type ScoreCell = {
  numbers: readonly string[];
  overtime: number | null | 'bad';
  spacedCount: boolean;
};

function readScoreCell(raw: string, pattern: RegExp, howMany: number): ScoreCell | null {
  const m = pattern.exec(raw.trim());
  if (m === null) return null;
  const numbers = m.slice(1, 1 + howMany).map((n) => n ?? '');
  const [, open, count, gap, mark, close] = m.slice(1 + howMany);
  if (mark === undefined) return { numbers, overtime: null, spacedCount: false };
  const spacedCount = count !== undefined && (gap ?? '') !== '' && open === undefined;
  if ((open === undefined) !== (close === undefined)) {
    return { numbers, overtime: 'bad', spacedCount };
  }
  const periods = count === undefined ? 1 : Number(count);
  const overtime = periods >= 1 && periods <= maxOvertimePeriods ? periods : 'bad';
  return { numbers, overtime, spacedCount };
}

const lookup = new Map<string, Field>();
for (const field of Object.keys(HEADER_NAMES) as Field[]) {
  for (const name of HEADER_NAMES[field]) lookup.set(normalizeName(name), field);
}

/** A value copied from the file into a message: control characters removed, kept short. */
function echo(value: string): string {
  const clean = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  const max = fixtureFileLimits.maxEchoCharacters;
  return clean.length > max ? `${clean.slice(0, max)}...` : clean;
}

const SAVE_AS_CSV = 'Save it as CSV (UTF-8) from your spreadsheet program and try again.';

function wrongFormat(text: string): string | null {
  const nul = String.fromCharCode(0);
  const replacement = String.fromCharCode(0xfffd);
  const reversedMark = String.fromCharCode(0xfffe);
  if (text.startsWith('PK')) {
    return `This looks like an Excel file, not a CSV file. ${SAVE_AS_CSV}`;
  }
  if (text.includes(nul) || text.startsWith(reversedMark)) {
    return `The file is not plain text (it may be UTF-16 or a binary file). ${SAVE_AS_CSV}`;
  }
  if (text.includes(replacement)) {
    return `The file has characters that could not be read (it is probably not UTF-8). ${SAVE_AS_CSV}`;
  }
  return null;
}

function emptyReport(fileProblem: string | null, rowsRead = 0): FixtureReport {
  return {
    fileProblem,
    fixtures: [],
    problems: [],
    omittedProblems: 0,
    problemsNote: null,
    warnings: [],
    rowsRead,
    columnsFound: [],
  };
}

function indexNames<T extends { id: string }>(
  items: readonly T[],
  namesOf: (item: T) => string[],
): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const item of items) {
    for (const name of namesOf(item)) {
      const key = normalizeName(name);
      if (key === '') continue;
      const ids = index.get(key) ?? [];
      if (!ids.includes(item.id)) ids.push(item.id);
      index.set(key, ids);
    }
  }
  return index;
}

function matchName(
  index: Map<string, string[]>,
  raw: string,
): { id: string } | { problem: 'none' | 'several' } {
  const ids = index.get(normalizeName(raw));
  if (!ids || ids.length === 0) return { problem: 'none' };
  if (ids.length > 1) return { problem: 'several' };
  return { id: ids[0] as string };
}

export function readFixtureSheet(csvText: string, season: SeasonNames): FixtureReport {
  const limits = fixtureFileLimits;
  if (csvText.length > limits.maxCharacters) {
    return emptyReport(
      `The file is too large (the limit is about ${Math.round(limits.maxCharacters / 1_000_000)} MB of text). Split it into smaller files.`,
    );
  }
  const wrong = wrongFormat(csvText);
  if (wrong) return emptyReport(wrong);
  const split = splitCsv(csvText);
  if (!split.ok) return emptyReport(split.message);

  const records = split.records;
  const headerIndex = records.findIndex((r) => r.cells.some((c) => c.trim() !== ''));
  if (headerIndex === -1) return emptyReport('The file is empty.');
  const header = records[headerIndex] as (typeof records)[number];
  if (header.cells.length > limits.maxColumns) {
    return emptyReport(
      `The file has more than ${limits.maxColumns} columns, which is not a fixtures sheet.`,
    );
  }

  // Find the columns.
  const columns = new Map<Field, number>();
  const warnings: RowProblem[] = [];
  header.cells.forEach((cell, index) => {
    const field = lookup.get(normalizeName(cell));
    if (!field) return;
    if (columns.has(field)) {
      warnings.push({
        rowNumber: header.row,
        message: `The first row has more than one "${FIELD_LABELS[field]}" column. I used the first and ignored the column "${echo(cell)}".`,
      });
    } else columns.set(field, index);
  });
  const missing = (['date', 'home', 'away'] as const).filter((f) => !columns.has(f));
  if (missing.length > 0) {
    return emptyReport(
      `The first row must name these columns: ${missing.map((f) => FIELD_LABELS[f]).join(', ')}. Put the column names in the first row.`,
    );
  }
  if (columns.has('score') && (columns.has('homeScore') || columns.has('awayScore'))) {
    return emptyReport(
      'The file has a score column and a home or away score column. Keep only one way of giving the scores.',
    );
  }
  if (columns.has('homeScore') !== columns.has('awayScore')) {
    return emptyReport(
      'The file has only one of the two score columns. Either give both or neither.',
    );
  }

  const dataRecords = records
    .slice(headerIndex + 1)
    .filter((r) => r.cells.some((c) => c.trim() !== ''));
  const usedColumns = [...columns.entries()].map(([field, index]) => ({ field, index }));
  if (dataRecords.length > limits.maxRows) {
    return emptyReport(
      `The file has more than ${limits.maxRows} rows, which is over the limit. Split it into smaller files.`,
      dataRecords.length,
    );
  }

  const teamIndex = indexNames(season.teams, (t) => [
    t.name,
    ...(t.shortName ? [t.shortName] : []),
  ]);
  const venueIndex = indexNames(season.venues, (v) => [v.name]);
  const teamsText = seasonTeamsText(season.teams);
  const venuesById = new Map<string, SeasonVenue>(season.venues.map((v) => [v.id, v]));

  const fixtures: DraftFixture[] = [];
  const problems: RowProblem[] = [];
  const seenGameNumber = new Map<number, number>();
  const seenReference = new Map<string, number>();
  const seenSlot = new Map<string, number>();
  let rowsRead = 0;

  for (const record of dataRecords) {
    rowsRead++;
    const rowNumber = record.row;
    const issues: string[] = [];
    const cell = (field: Field): string => {
      const i = columns.get(field);
      return i === undefined ? '' : (record.cells[i] ?? '').trim();
    };

    const tooLong = usedColumns.find(
      (c) => (record.cells[c.index] ?? '').length > limits.maxCellCharacters,
    );
    if (tooLong) {
      problems.push({
        rowNumber,
        message: `Row ${rowNumber}: the ${FIELD_LABELS[tooLong.field]} cell is far too long to be a fixture detail.`,
      });
      continue;
    }

    const rawDate = cell('date');
    let date: string | null = null;
    if (rawDate === '') issues.push('The date is empty.');
    else {
      date = parseDate(rawDate);
      if (date && isAmbiguousDate(rawDate)) {
        warnings.push({
          rowNumber,
          message: `Row ${rowNumber}: the date "${echo(rawDate)}" was read month first (${date}). If your file puts the day first, check this row.`,
        });
      }
      if (!date) {
        issues.push(
          `The date "${echo(rawDate)}" is not a date I can read. Use a form like 2026-11-02 or 11/2/2026 (month first).`,
        );
      }
    }

    const rawTime = cell('time');
    let time: string | null = null;
    if (rawTime !== '') {
      time = parseTime(rawTime);
      if (!time) {
        issues.push(
          `The time "${echo(rawTime)}" is not a time I can read. Use a form like 7:30 PM or 19:30.`,
        );
      }
    }

    let homeId: string | null = null;
    let awayId: string | null = null;
    for (const side of ['home', 'away'] as const) {
      const raw = cell(side);
      if (raw === '') {
        issues.push(`The ${side} team is empty.`);
        continue;
      }
      const found = matchName(teamIndex, raw);
      if ('id' in found) {
        if (side === 'home') homeId = found.id;
        else awayId = found.id;
      } else if (found.problem === 'none') {
        issues.push(`The ${side} team "${echo(raw)}" is not a team in this season. ${teamsText}`);
      } else {
        issues.push(`The ${side} team "${echo(raw)}" matches more than one team in this season.`);
      }
    }
    if (homeId !== null && homeId === awayId) {
      issues.push('The home and away teams are the same team.');
    }

    let venueId: string | null = null;
    const rawVenue = cell('venue');
    if (rawVenue !== '') {
      const found = matchName(venueIndex, rawVenue);
      if ('id' in found) venueId = found.id;
      else if (found.problem === 'none') {
        issues.push(`The venue "${echo(rawVenue)}" is not a venue in this season.`);
      } else
        issues.push(`The venue "${echo(rawVenue)}" matches more than one venue in this season.`);
    }

    const rawCourt = cell('court');
    let court: string | null = rawCourt === '' ? null : rawCourt;
    if (rawCourt !== '') {
      if (rawVenue === '') issues.push('A court is given without a venue.');
      else if (venueId !== null) {
        const courts = venuesById.get(venueId)?.courts ?? [];
        if (courts.length > 0) {
          const wanted = normalizeName(rawCourt);
          const bare = /^\d+$/.test(wanted) ? `court ${wanted}` : null;
          const found = courts.find((c) => {
            const key = normalizeName(c);
            return key === wanted || key === bare;
          });
          if (found) court = found;
          else issues.push(`The court "${echo(rawCourt)}" is not one of that venue's courts.`);
        }
      }
    }

    let gameNumber: number | null = null;
    const rawNumber = cell('gameNumber');
    if (rawNumber !== '') {
      gameNumber = parseWholeNumber(rawNumber, limits.maxGameNumber);
      if (gameNumber === null || gameNumber < 1) {
        gameNumber = null;
        issues.push(`The game number "${echo(rawNumber)}" is not a whole number of 1 or more.`);
      }
    }

    let finalScore: DraftFixture['finalScore'] = null;
    const overtimeProblem = (raw: string): string =>
      `The overtime mark in "${echo(raw)}" must be "OT" or a number of overtimes from 1 to ${maxOvertimePeriods} before it, with brackets only as a pair, such as "2OT" or "(OT)".`;
    const tieProblem = (raw: string): string =>
      `The score "${echo(raw)}" is a tie marked as overtime, and a tie cannot be decided in overtime.`;
    const rawScore = cell('score');
    const rawHomeScore = cell('homeScore');
    const rawAwayScore = cell('awayScore');
    if (rawScore !== '') {
      const read = readScoreCell(rawScore, BOTH_SCORES, 2);
      const home = read === null ? null : parseWholeNumber(read.numbers[0] ?? '', limits.maxScore);
      const away = read === null ? null : parseWholeNumber(read.numbers[1] ?? '', limits.maxScore);
      if (read === null || home === null || away === null) {
        issues.push(
          `The score "${echo(rawScore)}" must be two whole numbers from 0 to ${limits.maxScore}, home first, such as "61-60" or "61-60 OT".`,
        );
      } else if (read.overtime === 'bad') issues.push(overtimeProblem(rawScore));
      else if (read.overtime !== null && home === away) issues.push(tieProblem(rawScore));
      else finalScore = withOvertime(home, away, read.overtime);
    } else if (rawHomeScore !== '' || rawAwayScore !== '') {
      if (rawHomeScore === '' || rawAwayScore === '') {
        issues.push('Only one of the two final scores is filled in.');
      } else {
        // Either cell may carry the overtime mark ("61 OT"); two marks must agree.
        const homeCell = readScoreCell(rawHomeScore, ONE_SCORE, 1);
        const awayCell = readScoreCell(rawAwayScore, ONE_SCORE, 1);
        const home =
          homeCell === null ? null : parseWholeNumber(homeCell.numbers[0] ?? '', limits.maxScore);
        const away =
          awayCell === null ? null : parseWholeNumber(awayCell.numbers[0] ?? '', limits.maxScore);
        const spaced = homeCell?.spacedCount === true ? rawHomeScore : rawAwayScore;
        if (homeCell === null || awayCell === null || home === null || away === null) {
          issues.push(
            `The scores "${echo(rawHomeScore)}" and "${echo(rawAwayScore)}" must be whole numbers from 0 to ${limits.maxScore}.`,
          );
        } else if (homeCell.spacedCount || awayCell.spacedCount) {
          issues.push(
            `The score "${echo(spaced)}" is not clear: write a number of overtimes next to "OT", such as "61 2OT".`,
          );
        } else if (homeCell.overtime === 'bad' || awayCell.overtime === 'bad') {
          issues.push(overtimeProblem(homeCell.overtime === 'bad' ? rawHomeScore : rawAwayScore));
        } else if (
          homeCell.overtime !== null &&
          awayCell.overtime !== null &&
          homeCell.overtime !== awayCell.overtime
        ) {
          issues.push('The two scores are marked with different numbers of overtimes.');
        } else {
          const overtime = homeCell.overtime ?? awayCell.overtime;
          if (overtime !== null && home === away) {
            issues.push(tieProblem(`${rawHomeScore}, ${rawAwayScore}`));
          } else finalScore = withOvertime(home, away, overtime);
        }
      }
    }

    // Duplicates are judged against earlier rows that were themselves usable.
    const reference = cell('reference');
    if (gameNumber !== null) {
      const earlier = seenGameNumber.get(gameNumber);
      if (earlier !== undefined) {
        warnings.push({
          rowNumber,
          message: `Row ${rowNumber}: game number ${gameNumber} is also used on row ${earlier}.`,
        });
      }
    }
    if (reference !== '') {
      const earlier = seenReference.get(reference.toLowerCase());
      if (earlier !== undefined) {
        issues.push(
          `The outside reference "${echo(reference)}" is already used on row ${earlier}.`,
        );
      }
    }
    const slotKey = date && homeId && awayId ? `${date}|${time ?? ''}|${homeId}|${awayId}` : null;
    if (slotKey !== null) {
      const earlier = seenSlot.get(slotKey);
      if (earlier !== undefined) {
        issues.push(`This is the same game as row ${earlier} (same date, time and teams).`);
      }
    }

    if (issues.length > 0 || date === null || homeId === null || awayId === null) {
      problems.push({ rowNumber, message: `Row ${rowNumber}: ${issues.join(' ')}` });
      continue;
    }
    if (gameNumber !== null && !seenGameNumber.has(gameNumber)) {
      seenGameNumber.set(gameNumber, rowNumber);
    }
    if (reference !== '') seenReference.set(reference.toLowerCase(), rowNumber);
    if (slotKey !== null) seenSlot.set(slotKey, rowNumber);

    fixtures.push({
      rowNumber,
      date,
      time,
      homeTeamId: homeId,
      awayTeamId: awayId,
      venueId,
      court,
      round: cell('round') === '' ? null : cell('round'),
      gameNumber,
      outsideReference: reference === '' ? null : reference,
      finalScore,
    });
  }

  if (rowsRead === 0) return emptyReport('The file has column names but no games.');
  const omitted = Math.max(0, problems.length - limits.maxProblemsListed);
  return {
    fileProblem: null,
    fixtures,
    problems: problems.slice(0, limits.maxProblemsListed),
    omittedProblems: omitted,
    problemsNote: omitted > 0 ? `...and ${omitted} more rows have problems.` : null,
    warnings,
    rowsRead,
    columnsFound: [...columns.keys()].map((f) => FIELD_LABELS[f]),
  };
}

/** How many of the season's team names an unknown team's problem lists (step 2.166). */
export const listedTeamLimit = 30;

/**
 * The season's teams, said after an unknown team's problem (step 2.166) so the admin can
 * see which spelling the season uses: in the season's order, at most `listedTeamLimit`.
 */
function seasonTeamsText(teams: readonly SeasonTeam[]): string {
  if (teams.length === 0) return 'This season has no teams yet: add them first.';
  const names = teams.slice(0, listedTeamLimit).map((t) => t.name);
  const more = teams.length - names.length;
  return more > 0
    ? `This season's teams: ${names.join(', ')} and ${more} more.`
    : `This season's teams: ${names.join(', ')}.`;
}
