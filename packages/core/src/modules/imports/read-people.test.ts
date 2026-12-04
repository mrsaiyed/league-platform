import { describe, expect, it } from 'vitest';
import { possibleDuplicates, samePersonKey, unlikelyYearsOn } from './people-import-documents.ts';
import { nameKey, peopleTemplateHeadings, readPeopleSheet } from './read-people.ts';

const names = { teams: [{ id: 't-1', name: 'Eagles' }], venues: [] };

describe('readPeopleSheet (step 2.75)', () => {
  it('reads people, their teams and team-only rows; a known team by name, any capitals', () => {
    const report = readPeopleSheet(
      [
        peopleTemplateHeadings.join(','),
        'Zoë,Adams,2012-03-31,eagles,7,player',
        'Sam,Brown,31/01/2011,Hawks,,coach',
        ',,,Owls,,',
        'Ana,Cruz,,,,',
      ].join('\n'),
      names,
    );
    expect(report.fileProblem).toBeNull();
    expect(report.problems).toEqual([]);
    expect(
      report.rows.map((r) => [r.firstName, r.teamName, r.teamId, r.role, r.birthDate]),
    ).toEqual([
      ['Zoë', 'eagles', 't-1', 'player', '2012-03-31'],
      ['Sam', 'Hawks', null, 'coach', '2011-01-31'],
      ['', 'Owls', null, 'player', null],
      ['Ana', null, null, 'player', null],
    ]);
  });

  it('names each bad row in plain words and keeps the rest', () => {
    const report = readPeopleSheet(
      'First name,Last name,Birth date,Team,Role\nA,,,,\nB,C,2012-02-30,,\nD,E,,,boss\nF,G,,,',
      names,
    );
    expect(report.problems.map((p) => p.rowNumber)).toEqual([2, 3, 4]);
    expect(report.rows).toHaveLength(1);
  });

  it('refuses a file without the columns it needs', () => {
    expect(readPeopleSheet('Name,Age\nx,1', names).fileProblem).toMatch(/Last name/);
  });
});

describe('possible duplicates', () => {
  const known = [
    { id: 'p-1', firstName: 'Zoe', lastName: 'Adams', birthDate: '2012-03-31', teamName: null },
    { id: 'p-2', firstName: 'Sam', lastName: 'Brown', birthDate: '2000-01-01', teamName: null },
  ];
  it('matches names with marks ignored, not two different birth dates', () => {
    const rows = readPeopleSheet(
      'First name,Last name,Birth date\nZOË,adams,\nSam,Brown,2011-01-31\nNew,Person,',
      names,
    ).rows;
    const found = possibleDuplicates(rows, known);
    expect([...found.keys()]).toEqual([2]);
    expect(found.get(2)?.[0]?.id).toBe('p-1');
    expect(nameKey(' Zoë  Ann ')).toBe('zoe ann');
    expect(samePersonKey(rows[0]!)).toBe('zoe|adams|');
  });
});

describe('unlikely ages', () => {
  it('asks under 5 and from 80, not in between or in the future', () => {
    expect(unlikelyYearsOn('2023-01-01', '2026-12-02')).toBe(3);
    expect(unlikelyYearsOn('1940-01-01', '2026-12-02')).toBe(86);
    expect(unlikelyYearsOn('2012-12-03', '2026-12-02')).toBeUndefined();
    expect(unlikelyYearsOn('2027-01-01', '2026-12-02')).toBeUndefined();
  });
});

describe('the Division column (step 2.321)', () => {
  it('reads a district for each team, any heading of the four, a file of teams only', () => {
    for (const heading of ['Division', 'district', 'CONFERENCE', 'Group']) {
      const report = readPeopleSheet(`Team,${heading}\nSchool 1,North\nSchool 2,`, names);
      expect(report.fileProblem).toBeNull();
      expect(report.rows.map((r) => [r.teamName, r.divisionName])).toEqual([
        ['School 1', 'North'],
        ['School 2', undefined],
      ]);
    }
    expect(peopleTemplateHeadings).toContain('Division');
  });

  it('refuses a division with no team, and a team put in two divisions', () => {
    const report = readPeopleSheet(
      'First name,Last name,Team,Division\nAna,Cruz,,North\nBo,Diaz,Hawks,North\n,,hawks,south\n,,Hawks,NORTH',
      names,
    );
    expect(report.problems).toEqual([
      { rowNumber: 2, message: 'A division needs a team on the same row.' },
      { rowNumber: 4, message: 'This team is put in another division on row 3.' },
    ]);
    expect(report.rows.map((r) => r.rowNumber)).toEqual([3, 5]);
  });
});
