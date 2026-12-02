// Step 2.144: a league's own sheet often writes "61-60 OT" in its score column. The reader
// takes that as the overtime mark (and "2OT"), in one score column or in either of two.
import { describe, expect, it } from 'vitest';
import { readFixtureSheet, type SeasonNames } from './index.ts';

const season: SeasonNames = {
  teams: [
    { id: 't-lions', name: 'Lions' },
    { id: 't-hawks', name: 'Hawks' },
  ],
  venues: [],
};

function scoresOf(header: string, cells: readonly string[]) {
  const csv = [header, ...cells.map((c, i) => `2026-11-${10 + i},Lions,Hawks,${c}`)].join('\n');
  return readFixtureSheet(csv, season);
}

describe('the overtime mark in a fixtures file (step 2.144)', () => {
  it('reads one score column, home first, with or without an overtime mark', () => {
    const report = scoresOf('Date,Home,Away,Score', [
      '61-60 OT',
      '61-60 2OT',
      '70 - 68 (3 OT)',
      '61–55',
      '50:48 ot',
      '',
    ]);
    expect(report.problems).toEqual([]);
    expect(report.columnsFound).toContain('score');
    expect(report.fixtures.map((f) => f.finalScore)).toEqual([
      { home: 61, away: 60, overtimePeriods: 1 },
      { home: 61, away: 60, overtimePeriods: 2 },
      { home: 70, away: 68, overtimePeriods: 3 },
      { home: 61, away: 55 },
      { home: 50, away: 48, overtimePeriods: 1 },
      null,
    ]);
  });

  it('takes the mark from either of two score columns, and refuses two that disagree', () => {
    const report = scoresOf('Date,Home,Away,Home score,Away score', [
      '61 OT,60',
      '58,61 2OT',
      '61 OT,60 OT',
      '61 OT,60 2OT',
      '61,60',
    ]);
    expect(report.fixtures.map((f) => [f.rowNumber, f.finalScore])).toEqual([
      [2, { home: 61, away: 60, overtimePeriods: 1 }],
      [3, { home: 58, away: 61, overtimePeriods: 2 }],
      [4, { home: 61, away: 60, overtimePeriods: 1 }],
      [6, { home: 61, away: 60 }],
    ]);
    expect(report.problems).toEqual([
      {
        rowNumber: 5,
        message: 'Row 5: The two scores are marked with different numbers of overtimes.',
      },
    ]);
  });

  it('reads a spaced dash and a mark with no space before it (fix 1)', () => {
    const report = scoresOf('Date,Home,Away,Score', ['61 - 60 OT', '61-60OT', '61-60 2OT']);
    expect(report.problems).toEqual([]);
    expect(report.fixtures.map((f) => f.finalScore)).toEqual([
      { home: 61, away: 60, overtimePeriods: 1 },
      { home: 61, away: 60, overtimePeriods: 1 },
      { home: 61, away: 60, overtimePeriods: 2 },
    ]);
  });

  it('says what is wrong with a mark or a score it cannot read, repeating the cell', () => {
    const report = scoresOf('Date,Home,Away,Score', [
      '61-60 19OT',
      '61 60 OT',
      '61-60 (OT',
      '61-60 OT)',
      '60-60 OT',
    ]);
    expect(report.fixtures).toEqual([]);
    const mark = (cell: string) =>
      `The overtime mark in "${cell}" must be "OT" or a number of overtimes from 1 to 18 before it, with brackets only as a pair, such as "2OT" or "(OT)".`;
    expect(report.problems.map((p) => p.message)).toEqual([
      `Row 2: ${mark('61-60 19OT')}`,
      'Row 3: The score "61 60 OT" must be two whole numbers from 0 to 999, home first, such as "61-60" or "61-60 OT".',
      `Row 4: ${mark('61-60 (OT')}`,
      `Row 5: ${mark('61-60 OT)')}`,
      'Row 6: The score "60-60 OT" is a tie marked as overtime, and a tie cannot be decided in overtime.',
    ]);
  });

  it('refuses a number of overtimes set off by a space in two columns, and a tie in overtime', () => {
    const report = scoresOf('Date,Home,Away,Home score,Away score', [
      '6 1 OT,60',
      '61,60 0OT',
      '60 OT,60',
      '61 (2 OT),60',
    ]);
    expect(report.fixtures.map((f) => [f.rowNumber, f.finalScore])).toEqual([
      [5, { home: 61, away: 60, overtimePeriods: 2 }],
    ]);
    expect(report.problems.map((p) => p.message)).toEqual([
      'Row 2: The score "6 1 OT" is not clear: write a number of overtimes next to "OT", such as "61 2OT".',
      'Row 3: The overtime mark in "60 0OT" must be "OT" or a number of overtimes from 1 to 18 before it, with brackets only as a pair, such as "2OT" or "(OT)".',
      'Row 4: The score "60 OT, 60" is a tie marked as overtime, and a tie cannot be decided in overtime.',
    ]);
  });

  it('ignores a "Result" column beside the two score columns, as before step 2.144', () => {
    const report = scoresOf('Date,Home,Away,Home score,Away score,Result', [
      '61,60,Home win',
      '55,58,W',
    ]);
    expect(report.fileProblem).toBeNull();
    expect(report.problems).toEqual([]);
    expect(report.columnsFound).not.toContain('score');
    expect(report.fixtures.map((f) => f.finalScore)).toEqual([
      { home: 61, away: 60 },
      { home: 55, away: 58 },
    ]);
  });

  it('refuses a file with a score column beside the two score columns', () => {
    const report = scoresOf('Date,Home,Away,Score,Home score,Away score', ['61-60,61,60']);
    expect(report.fileProblem).toBe(
      'The file has a score column and a home or away score column. Keep only one way of giving the scores.',
    );
  });
});
