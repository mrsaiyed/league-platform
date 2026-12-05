// Reads a people-and-teams spreadsheet (step 2.75, P4 §3, O-4) with the CSV reader of step
// 2.10: one row a person, optionally on a team; a row with a team and no name names a team
// only. A team the season has already got (by name, capitals ignored) is used; any other is
// created on apply. A row with a team may name its division (step 2.321: an association's
// district), which applying creates in the season when it is not there (division-plan.ts).
// Nothing here reads the league's people: possible duplicates are found when the preview
// is shown and again when it is applied, so they are never out of date.
import { splitCsv } from './csv-text.ts';
import type { RowProblem, SeasonNames } from './read-fixtures.ts';

export type PersonRole = 'player' | 'coach';

/** One row of the file, as read. */
export type PersonRow = {
  readonly rowNumber: number;
  /** Empty for a row that names a team only. */
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string | null;
  readonly teamName: string | null;
  /** The season's team of that name, or null when applying creates it. */
  readonly teamId: string | null;
  readonly jerseyNumber: string | null;
  readonly role: PersonRole;
  /** The division the row puts its team in (step 2.321); absent when the file gives none. */
  readonly divisionName?: string;
};

export type PeopleReport = {
  readonly fileProblem: string | null;
  readonly rows: readonly PersonRow[];
  readonly problems: readonly RowProblem[];
  readonly omittedProblems: number;
  readonly problemsNote: string | null;
  readonly warnings: readonly RowProblem[];
  readonly rowsRead: number;
  readonly columnsFound: readonly string[];
};

export const peopleFileLimits = { maxRows: 5000, maxProblems: 50 } as const;

/** The columns the reader knows, with the headings it accepts for each (spaces and case ignored). */
const COLUMNS = {
  firstName: ['firstname', 'first', 'givenname', 'forename'],
  lastName: ['lastname', 'last', 'surname', 'familyname'],
  birthDate: ['birthdate', 'dateofbirth', 'dob', 'born'],
  team: ['team', 'teamname'],
  jerseyNumber: ['number', 'jersey', 'jerseynumber', 'shirt', 'no'],
  role: ['role'],
  division: ['division', 'district', 'conference', 'group'],
} as const;
type Column = keyof typeof COLUMNS;

/** The template's first row (people-template.csv): the headings in this order. */
export const peopleTemplateHeadings = [
  'First name',
  'Last name',
  'Birth date',
  'Team',
  'Number',
  'Role',
  'Division',
] as const;

const headingKey = (cell: string) => cell.toLowerCase().replace(/[^a-z]/g, '');

/** A name with marks taken off its letters, spaces squeezed and capitals ignored: "Zoë" is "zoe". */
export function nameKey(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/;
const dayFirst = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** A birth date as yyyy-mm-dd; the file may write it so or as day/month/year. */
function readBirthDate(cell: string): string | undefined {
  const iso = isoDate.exec(cell);
  const parts = iso
    ? [iso[1], iso[2], iso[3]]
    : (() => {
        const d = dayFirst.exec(cell);
        return d ? [d[3], d[2]?.padStart(2, '0'), d[1]?.padStart(2, '0')] : undefined;
      })();
  if (parts === undefined) return undefined;
  const text = `${parts[0]}-${parts[1]}-${parts[2]}`;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
    ? text
    : undefined;
}

export function readPeopleSheet(text: string, names: SeasonNames): PeopleReport {
  const empty = { rows: [], problems: [], omittedProblems: 0, problemsNote: null, warnings: [] };
  const split = splitCsv(text);
  if (!split.ok) return { ...empty, fileProblem: split.message, rowsRead: 0, columnsFound: [] };
  const records = split.records.filter((r) => r.cells.some((c) => c.trim() !== ''));
  const header = records[0];
  if (header === undefined) {
    return { ...empty, fileProblem: 'The file is empty.', rowsRead: 0, columnsFound: [] };
  }
  const at = new Map<Column, number>();
  const columnsFound: string[] = [];
  header.cells.forEach((cell, index) => {
    const key = headingKey(cell);
    for (const [column, accepted] of Object.entries(COLUMNS) as [Column, readonly string[]][]) {
      if (!at.has(column) && accepted.includes(key)) {
        at.set(column, index);
        columnsFound.push(cell.trim());
      }
    }
  });
  const body = records.slice(1);
  if (!(at.has('lastName') || at.has('team'))) {
    return {
      ...empty,
      fileProblem:
        'The first row must name the columns: at least "Last name" (with "First name"), or "Team". The template shows them all.',
      rowsRead: body.length,
      columnsFound,
    };
  }
  if (body.length > peopleFileLimits.maxRows) {
    return {
      ...empty,
      fileProblem: `This file has more than ${peopleFileLimits.maxRows} rows. Split it into smaller files.`,
      rowsRead: body.length,
      columnsFound,
    };
  }
  const teamsByName = new Map(names.teams.map((t) => [nameKey(t.name), t.id]));
  /** Step 2.321: each team's division as the file first gave it, and on which row. */
  const divisionOfTeam = new Map<string, { name: string; rowNumber: number }>();
  /** The row's division, checked: '' for none, undefined when the row is refused. */
  const readDivision = (row: number, teamName: string, divisionName: string) => {
    if (divisionName === '') return '';
    if (teamName === '') {
      problem(row, 'A division needs a team on the same row.');
      return undefined;
    }
    if (divisionName.length > 120) {
      problem(row, 'The division name is longer than 120 letters.');
      return undefined;
    }
    const before = divisionOfTeam.get(nameKey(teamName));
    if (before !== undefined && nameKey(before.name) !== nameKey(divisionName)) {
      problem(row, `This team is put in another division on row ${before.rowNumber}.`);
      return undefined;
    }
    if (before === undefined) {
      divisionOfTeam.set(nameKey(teamName), { name: divisionName, rowNumber: row });
    }
    return divisionName;
  };
  const rows: PersonRow[] = [];
  const problems: RowProblem[] = [];
  let omitted = 0;
  const problem = (rowNumber: number, message: string) => {
    if (problems.length < peopleFileLimits.maxProblems) problems.push({ rowNumber, message });
    else omitted += 1;
  };
  for (const record of body) {
    const cell = (column: Column) => {
      const index = at.get(column);
      return index === undefined ? '' : (record.cells[index] ?? '').trim();
    };
    const firstName = cell('firstName');
    const lastName = cell('lastName');
    const teamName = cell('team');
    const birthCell = cell('birthDate');
    const roleCell = cell('role').toLowerCase();
    const jersey = cell('jerseyNumber');
    const divisionCell = cell('division');
    const row = record.row;
    if (firstName === '' && lastName === '') {
      if (teamName === '') problem(row, 'This row has neither a name nor a team.');
      else if (teamName.length > 80) problem(row, 'The team name is longer than 80 letters.');
      else {
        const divisionName = readDivision(row, teamName, divisionCell);
        if (divisionName !== undefined) {
          rows.push({
            rowNumber: row,
            firstName: '',
            lastName: '',
            birthDate: null,
            teamName,
            teamId: teamsByName.get(nameKey(teamName)) ?? null,
            jerseyNumber: null,
            role: 'player',
            ...(divisionName === '' ? {} : { divisionName }),
          });
        }
      }
      continue;
    }
    if (firstName === '' || lastName === '') {
      problem(row, 'A person needs both a first name and a last name.');
      continue;
    }
    if (firstName.length > 100 || lastName.length > 100) {
      problem(row, 'A name is longer than 100 letters.');
      continue;
    }
    const birthDate = birthCell === '' ? null : readBirthDate(birthCell);
    if (birthDate === undefined) {
      // The cell is not repeated: a report keeps no birth date (step 2.75 fix 1).
      problem(row, 'The birth date is not a date. Write it as 2012-03-31 or 31/03/2012.');
      continue;
    }
    if (roleCell !== '' && roleCell !== 'player' && roleCell !== 'coach') {
      problem(row, 'The role is "player" or "coach".');
      continue;
    }
    if (jersey.length > 3) {
      problem(row, 'A number has at most three characters.');
      continue;
    }
    if (teamName === '' && (jersey !== '' || roleCell !== '')) {
      problem(row, 'A number or a role needs a team on the same row.');
      continue;
    }
    if (teamName.length > 80) {
      problem(row, 'The team name is longer than 80 letters.');
      continue;
    }
    const divisionName = readDivision(row, teamName, divisionCell);
    if (divisionName === undefined) continue;
    rows.push({
      rowNumber: row,
      firstName,
      lastName,
      birthDate,
      teamName: teamName === '' ? null : teamName,
      teamId: teamName === '' ? null : (teamsByName.get(nameKey(teamName)) ?? null),
      jerseyNumber: jersey === '' ? null : jersey,
      role: roleCell === 'coach' ? 'coach' : 'player',
      ...(divisionName === '' ? {} : { divisionName }),
    });
  }
  return {
    fileProblem:
      rows.length === 0 && problems.length === 0 ? 'The file has no rows to import.' : null,
    rows,
    problems,
    omittedProblems: omitted,
    problemsNote:
      problems.length > 0
        ? 'Rows with a problem are left out. Fix them in the file and upload it again, or apply the rest.'
        : null,
    warnings: [],
    rowsRead: body.length,
    columnsFound,
  };
}
