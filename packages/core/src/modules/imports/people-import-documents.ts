// What a people-and-teams import (step 2.75) keeps in its row and needs from storage, and the
// rules its commands share: who may run it, which rows look like people already in the
// league, and which birth dates are unlikely enough to ask about.
import { z } from 'zod';
import type { CommandContext } from '../../command/index.ts';
import { hasPermission, leagueScope, readOnlyLeagueStatuses } from '../access/index.ts';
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
};

export type PeopleImportTx = ImportsTx & {
  readonly people: PeopleStore;
  readonly teams: TeamsStore;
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
});
export type PeopleReportDocument = PeopleReport & { readonly version: 1; readonly people: true };

export function peopleReportDocumentOf(report: PeopleReport): PeopleReportDocument {
  return { version: 1, people: true, ...report };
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
});
export type CreatedPeople = z.infer<typeof createdDocument>;

export function parseCreatedPeople(stored: unknown): CreatedPeople | undefined {
  const parsed = createdDocument.safeParse(stored);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Who may import people: `people.import` league-wide; a file that puts people on teams
 * needs `teams.manage` and `rosters.manage` at the season's program too, and one with birth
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
  if (report?.rows.some((r) => r.teamName !== null)) {
    const scope = await seasonScopeOf(tx, found?.seasonId ?? null);
    if (!(await hasPermission(context, tx, 'teams.manage', scope))) return false;
    if (!(await hasPermission(context, tx, 'rosters.manage', scope))) return false;
  }
  if (report?.rows.some((r) => r.birthDate !== null)) {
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

/** The league's people not in the bin, with birth dates, for matching only. */
export async function knownPeople(tx: PeopleImportTx): Promise<readonly KnownPerson[]> {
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
        });
      }
    }
    if (page.length < 500) return people;
  }
}
