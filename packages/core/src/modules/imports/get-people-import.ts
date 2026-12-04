// Shows a people-and-teams import for the preview and the result (step 2.75): what applying
// will create, the rows that may be people already in the league (found now, against the
// league as it is), and the birth dates unlikely enough to ask about. The uploaded text is
// never returned (T-80). Only staff who may import people read it, so names are shown whole,
// as on Admin -> People; nothing here reaches a public page.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { hasPermission, leagueScope } from '../access/index.ts';
import {
  knownPeople,
  mayImportPeople,
  parseCreatedPeople,
  parsePeopleReport,
  peopleSummaryOf,
  possibleDuplicates,
  sameInFileGroups,
  unlikelyYearsOn,
  type KnownPerson,
  type PeopleImportTx,
} from './people-import-documents.ts';
import { planDivisions, type DivisionPlan } from './division-plan.ts';
import { parseFixtureReport } from './import-documents.ts';
import type { ImportStatus } from './ports.ts';
import type { RowProblem } from './read-fixtures.ts';
import type { PersonRow } from './read-people.ts';

export type GetPeopleImportError = { readonly code: 'import-not-found' };

/** How many rows the preview lists; the rest are counted. */
export const previewPeopleLimit = 100;

export type PeopleImportView = {
  readonly id: string;
  readonly seasonId: string;
  readonly status: ImportStatus;
  readonly fileName: string | null;
  readonly version: number;
  readonly fileProblem: string | null;
  readonly rowsRead: number;
  readonly columnsFound: readonly string[];
  /**
   * Distinct people the file names, each group of `sameInFile` counted as one (its fewest:
   * `peopleCountOf` counts the groups by the admin's answers, step 2.298), teams it
   * creates, and places on rosters.
   */
  readonly peopleCount: number;
  readonly teamsToCreate: readonly string[];
  readonly rosterCount: number;
  /**
   * Step 2.321, while the preview waits: the divisions the file names that the season has
   * not got, where each team goes ('stays' ones too), and the teams not moved (S-326).
   */
  readonly divisions: DivisionPlan;
  readonly rows: readonly PersonRow[];
  readonly duplicates: readonly {
    readonly rowNumber: number;
    /** The row's own name and birth year (fix 3): the preview lists only the first rows. */
    readonly firstName: string;
    readonly lastName: string;
    /** Shown only to who may read birth dates (people.read_sensitive). */
    readonly birthYear: string | null;
    readonly matches: readonly {
      readonly id: string;
      readonly name: string;
      /** Shown only to who may read birth dates (people.read_sensitive). */
      readonly birthYear: string | null;
      readonly teamName: string | null;
    }[];
  }[];
  /**
   * Rows of the file with the same name and the same birth date, or none (fix 3, M4): the
   * admin answers whether each group is one person or one per row (S-295), never merged unasked.
   */
  readonly sameInFile: readonly {
    readonly rowNumbers: readonly number[];
    readonly firstName: string;
    readonly lastName: string;
  }[];
  readonly unlikelyAges: readonly { readonly rowNumber: number; readonly years: number }[];
  readonly problems: readonly RowProblem[];
  readonly omittedProblems: number;
  readonly problemsNote: string | null;
  /** Once applied: what it created. */
  readonly created: {
    readonly people: number;
    readonly teams: number;
    readonly entries: number;
    /** Step 2.321: divisions created, and teams of the season put in or moved to one. */
    readonly divisions: number;
    readonly moved: number;
  };
  /** Once applied: the rows whose place on a roster a roster rule refused. */
  readonly refused: readonly { readonly rowNumber: number; readonly code: string }[];
  /** A preview erased unused: older than its lifetime, or a person was erased. */
  readonly expired: boolean;
};

export const getPeopleImport = defineCommand({
  name: 'imports.get_people_import',
  permission: 'people.import',
  input: z.object({ importId: z.uuid() }),
  allowed: async (context, input, tx: PeopleImportTx) =>
    mayImportPeople(context, tx, await tx.imports.find(input.importId), false),
  run: async ({ context, input, tx }): Promise<Result<PeopleImportView, GetPeopleImportError>> => {
    // A preview past its lifetime loses its rows before anyone reads them (fix 1).
    await tx.peopleImport.eraseOldPreviews();
    const found = await tx.imports.find(input.importId);
    if (found === undefined || found.kind !== 'people' || found.seasonId === null) {
      return fail({ code: 'import-not-found' });
    }
    const report = parsePeopleReport(found.report);
    const created = parseCreatedPeople(found.created);
    const ready = found.status === 'ready';
    // Fix 1: rows are shown only while the preview waits; once applied, undone or erased the
    // report holds none, and none is returned whatever it holds.
    const rows = ready ? (report?.rows ?? []) : [];
    const personRows = rows.filter((r) => r.lastName !== '');
    const summary = report === undefined ? undefined : peopleSummaryOf(report);
    const duplicates = ready
      ? possibleDuplicates(personRows, await knownPeople(tx, found.seasonId))
      : new Map<number, readonly KnownPerson[]>();
    const birthYears = await hasPermission(context, tx, 'people.read_sensitive', leagueScope);
    const today = ready ? await tx.people.leagueToday() : '';
    const rowOf = new Map(personRows.map((r) => [r.rowNumber, r]));
    const yearOf = (birthDate: string | null) =>
      birthYears && birthDate !== null ? birthDate.slice(0, 4) : null;
    return ok({
      id: found.id,
      seasonId: found.seasonId,
      status: found.status,
      fileName: found.fileName,
      version: found.version,
      // An import that failed before step 2.296 kept a fixtures-shaped report: its reason is
      // still read from it (2.296 review L2), never shown as a failure with no reason.
      fileProblem:
        report?.fileProblem ??
        (report === undefined ? parseFixtureReport(found.report)?.fileProblem : null) ??
        null,
      rowsRead: report?.rowsRead ?? 0,
      columnsFound: report?.columnsFound ?? [],
      peopleCount: summary?.people ?? 0,
      teamsToCreate: summary?.teamsToCreate ?? [],
      rosterCount: summary?.roster ?? 0,
      divisions: ready
        ? await planDivisions(tx, found.seasonId, rows)
        : { divisionsToCreate: [], placements: [], refused: [] },
      rows: rows.slice(0, previewPeopleLimit),
      duplicates: [...duplicates].map(([rowNumber, matches]) => ({
        rowNumber,
        firstName: rowOf.get(rowNumber)?.firstName ?? '',
        lastName: rowOf.get(rowNumber)?.lastName ?? '',
        birthYear: yearOf(rowOf.get(rowNumber)?.birthDate ?? null),
        matches: matches.map((m) => ({
          id: m.id,
          name: `${m.firstName} ${m.lastName}`,
          birthYear: yearOf(m.birthDate),
          teamName: m.teamName,
        })),
      })),
      sameInFile: sameInFileGroups(personRows).map((group) => ({
        rowNumbers: group.map((r) => r.rowNumber),
        firstName: group[0]?.firstName ?? '',
        lastName: group[0]?.lastName ?? '',
      })),
      unlikelyAges: ready
        ? personRows.flatMap((r) => {
            const years = r.birthDate === null ? undefined : unlikelyYearsOn(r.birthDate, today);
            return years === undefined ? [] : [{ rowNumber: r.rowNumber, years }];
          })
        : [],
      problems: report?.problems ?? [],
      omittedProblems: report?.omittedProblems ?? 0,
      problemsNote: report?.problemsNote ?? null,
      created: {
        people: created?.personIds.length ?? 0,
        teams: created?.teamIds.length ?? 0,
        entries: created?.entryIds.length ?? 0,
        divisions: created?.divisionIds?.length ?? 0,
        moved: created?.movedTeams?.length ?? 0,
      },
      refused: created?.refused ?? [],
      expired: report?.expired === true,
    });
  },
});
