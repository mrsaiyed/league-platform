// What a people-and-teams import (step 2.75) keeps in its row and needs from storage, and the
// rules its commands share: who may run it, which rows look like people already in the
// league, and which birth dates are unlikely enough to ask about.
import { z } from 'zod';
import type { CommandContext } from '../../command/index.ts';
import { hasPermission, leagueScope, readOnlyLeagueStatuses } from '../access/index.ts';
import type { DivisionsStore } from '../leagues/index.ts';
import type { PeopleStore } from '../people/index.ts';
import type { TeamsStore } from '../teams/index.ts';
import type { ImportRecord, ImportsTx } from './ports.ts';
import { seasonScopeOf } from './policy.ts';
import { nameKey, type PeopleReport, type PersonRow } from './read-people.ts';

/** What undoing needs that the people and teams stores do not offer: removing rows outright. */
export type PeopleImportStore = {
  /**
   * Deletes exactly these rows, in one go, while each is as the import made it (version 1,
   * not in the bin, nothing else on its roster or pointing at it): 'changed' and nothing
   * deleted otherwise.
   */
  readonly removeImported: (created: CreatedPeople) => Promise<'removed' | 'changed'>;
  /**
   * Erases the rows of the league's previews not applied that are older than
   * peoplePreviewHours (step 2.75 fix 1): each becomes failed, marked expired. How many.
   */
  readonly eraseOldPreviews: () => Promise<number>;
};

export type PeopleImportTx = ImportsTx & {
  readonly people: PeopleStore;
  readonly teams: TeamsStore;
  /** Step 2.321: the season's divisions, which a Division column creates and fills. */
  readonly divisions: DivisionsStore;
  readonly peopleImport: PeopleImportStore;
};

const problem = z.strictObject({ rowNumber: z.number().int(), message: z.string() });
const row = z.strictObject({
  rowNumber: z.number().int(),
  firstName: z.string(),
  lastName: z.string(),
  birthDate: z.string().nullable(),
  teamName: z.string().nullable(),
  teamId: z.string().nullable(),
  jerseyNumber: z.string().nullable(),
  role: z.enum(['player', 'coach']),
  divisionName: z.string().optional(),
});
const reportDocument = z.strictObject({
  version: z.literal(1),
  people: z.literal(true),
  fileProblem: z.string().nullable(),
  rows: z.array(row),
  problems: z.array(problem),
  omittedProblems: z.number().int(),
  problemsNote: z.string().nullable(),
  warnings: z.array(problem),
  rowsRead: z.number().int(),
  columnsFound: z.array(z.string()),
  summary: z
    .strictObject({
      people: z.number().int(),
      roster: z.number().int(),
      teamsToCreate: z.array(z.string()),
      hasTeams: z.boolean(),
      hasBirthDates: z.boolean(),
      hasDivisions: z.boolean().optional(),
    })
    .optional(),
  expired: z.literal(true).optional(),
});

/** What a report keeps of its rows once they are gone: counts and what decides who may act. */
export type PeopleSummary = {
  readonly people: number;
  readonly roster: number;
  readonly teamsToCreate: readonly string[];
  readonly hasTeams: boolean;
  readonly hasBirthDates: boolean;
  /** The file puts teams in divisions (step 2.321): `divisions.manage` is needed too. */
  readonly hasDivisions?: boolean;
};

export type PeopleReportDocument = PeopleReport & {
  readonly version: 1;
  readonly people: true;
  /** Set once the rows are erased (step 2.75 fix 1): what the record still says. */
  readonly summary?: PeopleSummary;
  /** Set when a preview was erased unused: older than its lifetime, or a person erased. */
  readonly expired?: true;
};

/** How long a preview not applied keeps its rows (step 2.75 fix 1): then they are erased. */
export const peoplePreviewHours = 24;

/** The counts and flags of a report, from its rows while it has them, else as kept. */
export function peopleSummaryOf(report: PeopleReportDocument): PeopleSummary {
  if (report.summary !== undefined) return report.summary;
  const personRows = report.rows.filter((r) => r.lastName !== '');
  return {
    people: new Set(personRows.map(samePersonKey)).size,
    roster: personRows.filter((r) => r.teamName !== null).length,
    teamsToCreate: [
      ...new Set(
        report.rows.flatMap((r) => (r.teamName !== null && r.teamId === null ? [r.teamName] : [])),
      ),
    ],
    hasTeams: report.rows.some((r) => r.teamName !== null),
    hasBirthDates: report.rows.some((r) => r.birthDate !== null),
    hasDivisions: report.rows.some((r) => r.divisionName !== undefined),
  };
}

/**
 * The report without its rows (step 2.75 fix 1): no name and no birth date stays in an
 * import once it is applied, undone or given up. Kept: the counts, the refused rows' line
 * numbers and reasons (which repeat nothing from the file), and what decides who may undo.
 */
export function withoutRows(report: PeopleReportDocument): PeopleReportDocument {
  return { ...report, rows: [], warnings: [], summary: peopleSummaryOf(report) };
}

export function peopleReportDocumentOf(report: PeopleReport): PeopleReportDocument {
  return { version: 1, people: true, ...report };
}

/** A people import that failed before its file was read: no rows, the reason only (2.296). */
export function failedPeopleReport(fileProblem: string): PeopleReportDocument {
  return peopleReportDocumentOf({
    fileProblem,
    rows: [],
    problems: [],
    omittedProblems: 0,
    problemsNote: null,
    warnings: [],
    rowsRead: 0,
    columnsFound: [],
  });
}

export function parsePeopleReport(stored: unknown): PeopleReportDocument | undefined {
  const parsed = reportDocument.safeParse(stored);
  return parsed.success ? (parsed.data as PeopleReportDocument) : undefined;
}

const createdDocument = z.strictObject({
  version: z.literal(1),
  personIds: z.array(z.string()),
  teamIds: z.array(z.string()),
  entryIds: z.array(z.string()),
  /** Rows whose place on a roster a roster rule refused (step 2.75 fix 1): number and code. */
  refused: z.array(z.strictObject({ rowNumber: z.number().int(), code: z.string() })).optional(),
  /** Step 2.321: the divisions the apply created, which undo removes. */
  divisionIds: z.array(z.string()).optional(),
  /** Step 2.321: teams of the season the apply put in a division, for undo to put back. */
  movedTeams: z
    .array(
      z.strictObject({
        teamId: z.string(),
        fromDivisionId: z.string().nullable(),
        version: z.number().int(),
      }),
    )
    .optional(),
  /** The apply put "children in full" back to no (S-109): undo says so. */
  clearedChildrenInFull: z.literal(true).optional(),
  /** What the apply cleared, as saved, for the undo to write back (step 2.75 fix 2). */
  clearedSettings: z
    .array(
      z.strictObject({
        key: z.string(),
        document: z.strictObject({ version: z.number().int(), value: z.unknown() }),
      }),
    )
    .max(2)
    .optional(),
});
export type CreatedPeople = z.infer<typeof createdDocument>;

export function parseCreatedPeople(stored: unknown): CreatedPeople | undefined {
  const parsed = createdDocument.safeParse(stored);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Who may import people: `people.import` league-wide; a file that puts people on teams
 * needs `teams.manage` and `rosters.manage` at the season's program too (and `divisions.manage`
 * when it names divisions, step 2.321), and one with birth
 * dates needs `people.read_sensitive` (R-16, T-76). Not while the league is read-only.
 */
export async function mayImportPeople(
  context: CommandContext,
  tx: ImportsTx,
  found: ImportRecord | undefined,
  changing: boolean,
): Promise<boolean> {
  if (!(await hasPermission(context, tx, 'people.import', leagueScope))) return false;
  const report = found === undefined ? undefined : parsePeopleReport(found.report);
  const summary = report === undefined ? undefined : peopleSummaryOf(report);
  if (summary?.hasTeams === true) {
    const scope = await seasonScopeOf(tx, found?.seasonId ?? null);
    if (!(await hasPermission(context, tx, 'teams.manage', scope))) return false;
    if (!(await hasPermission(context, tx, 'rosters.manage', scope))) return false;
    if (summary.hasDivisions === true) {
      if (!(await hasPermission(context, tx, 'divisions.manage', scope))) return false;
    }
  }
  if (summary?.hasBirthDates === true) {
    if (!(await hasPermission(context, tx, 'people.read_sensitive', leagueScope))) return false;
  }
  if (!changing) return true;
  const status = await tx.access.leagueStatus();
  return status !== undefined && !readOnlyLeagueStatuses.includes(status);
}

/** A person of the league a row may be (the same name, letters with marks matched plainly). */
export type KnownPerson = {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string | null;
  /** The team of the import's season they are on now, if any: shown to tell people apart. */
  readonly teamName: string | null;
};

const personKey = (first: string, last: string) => `${nameKey(first)}|${nameKey(last)}`;

/**
 * The league's people each person row may be: the same first and last name, and not two
 * different birth dates. Never merged here: the preview shows them and the admin chooses.
 */
export function possibleDuplicates(
  rows: readonly PersonRow[],
  known: readonly KnownPerson[],
): ReadonlyMap<number, readonly KnownPerson[]> {
  const byName = new Map<string, KnownPerson[]>();
  for (const person of known) {
    const key = personKey(person.firstName, person.lastName);
    byName.set(key, [...(byName.get(key) ?? []), person]);
  }
  const found = new Map<number, readonly KnownPerson[]>();
  for (const r of rows) {
    if (r.lastName === '') continue;
    const same = (byName.get(personKey(r.firstName, r.lastName)) ?? []).filter(
      (p) => r.birthDate === null || p.birthDate === null || p.birthDate === r.birthDate,
    );
    if (same.length > 0) found.set(r.rowNumber, same);
  }
  return found;
}

/** Rows of one person in the file: the same name and not two different birth dates. */
export function samePersonKey(r: PersonRow): string {
  return `${personKey(r.firstName, r.lastName)}|${r.birthDate ?? ''}`;
}

/**
 * The rows of the file that are one person by `samePersonKey` (fix 3, M4): the same name and
 * the same birth date, or none. Shown on the preview, so two people of one name are never
 * merged unseen; each group's row numbers in file order.
 */
export function sameInFileGroups(rows: readonly PersonRow[]): readonly (readonly PersonRow[])[] {
  const byKey = new Map<string, PersonRow[]>();
  for (const r of rows) {
    const key = samePersonKey(r);
    byKey.set(key, [...(byKey.get(key) ?? []), r]);
  }
  return [...byKey.values()].filter((group) => group.length > 1);
}

/** Younger than this, or this old and older, a birth date is asked about before it is saved. */
export const unlikelyAge = { under: 5, from: 80 } as const;

/** Whole years from a birth date to a day, both yyyy-mm-dd. */
export function yearsBetween(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/** How old a birth date makes someone when that is unlikely enough to ask; else undefined. */
export function unlikelyYearsOn(birthDate: string, today: string): number | undefined {
  const years = yearsBetween(birthDate, today);
  if (years < 0) return undefined;
  return years < unlikelyAge.under || years >= unlikelyAge.from ? years : undefined;
}

/**
 * The league's people not in the bin, with birth dates (for matching only) and the team of
 * the import's season each is on now.
 */
export async function knownPeople(
  tx: PeopleImportTx,
  seasonId: string,
): Promise<readonly KnownPerson[]> {
  const teamOf = new Map<string, string>();
  for (const team of (await tx.imports.seasonNames(seasonId)).teams) {
    for (const line of await tx.teams.listRoster(team.id)) {
      if (line.leftOn === null) teamOf.set(line.personId, team.name);
    }
  }
  const people: KnownPerson[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await tx.people.list({ limit: 500, offset, sensitive: true });
    for (const p of page) {
      if (!p.binned) {
        people.push({
          id: p.id,
          firstName: p.firstName,
          lastName: p.lastName,
          birthDate: p.sensitive?.birthDate ?? null,
          teamName: teamOf.get(p.id) ?? null,
        });
      }
    }
    if (page.length < 500) return people;
  }
}
