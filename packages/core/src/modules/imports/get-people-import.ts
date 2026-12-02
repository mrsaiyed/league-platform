// Shows a people-and-teams import for the preview and the result (step 2.75): what applying
// will create, the rows that may be people already in the league (found now, against the
// league as it is), and the birth dates unlikely enough to ask about. The uploaded text is
// never returned (T-80). Only staff who may import people read it, so names are shown whole,
// as on Admin -> People; nothing here reaches a public page.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import {
  knownPeople,
  mayImportPeople,
  parseCreatedPeople,
  parsePeopleReport,
  possibleDuplicates,
  samePersonKey,
  unlikelyYearsOn,
  type PeopleImportTx,
} from './people-import-documents.ts';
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
  /** Distinct people the file names, teams it creates, and places on rosters. */
  readonly peopleCount: number;
  readonly teamsToCreate: readonly string[];
  readonly rosterCount: number;
  readonly rows: readonly PersonRow[];
  readonly duplicates: readonly {
    readonly rowNumber: number;
    readonly matches: readonly { readonly id: string; readonly name: string }[];
  }[];
  readonly unlikelyAges: readonly { readonly rowNumber: number; readonly years: number }[];
  readonly problems: readonly RowProblem[];
  readonly omittedProblems: number;
  readonly problemsNote: string | null;
  /** Once applied: what it created. */
  readonly created: { readonly people: number; readonly teams: number; readonly entries: number };
};

export const getPeopleImport = defineCommand({
  name: 'imports.get_people_import',
  permission: 'people.import',
  input: z.object({ importId: z.uuid() }),
  allowed: async (context, input, tx: PeopleImportTx) =>
    mayImportPeople(context, tx, await tx.imports.find(input.importId), false),
  run: async ({ input, tx }): Promise<Result<PeopleImportView, GetPeopleImportError>> => {
    const found = await tx.imports.find(input.importId);
    if (found === undefined || found.kind !== 'people' || found.seasonId === null) {
      return fail({ code: 'import-not-found' });
    }
    const report = parsePeopleReport(found.report);
    const created = parseCreatedPeople(found.created);
    const rows = report?.rows ?? [];
    const personRows = rows.filter((r) => r.lastName !== '');
    const ready = found.status === 'ready';
    const duplicates = ready ? possibleDuplicates(personRows, await knownPeople(tx)) : new Map();
    const today = ready ? await tx.people.leagueToday() : '';
    return ok({
      id: found.id,
      seasonId: found.seasonId,
      status: found.status,
      fileName: found.fileName,
      version: found.version,
      fileProblem: report?.fileProblem ?? null,
      rowsRead: report?.rowsRead ?? 0,
      columnsFound: report?.columnsFound ?? [],
      peopleCount: new Set(personRows.map(samePersonKey)).size,
      teamsToCreate: [
        ...new Set(
          rows.flatMap((r) => (r.teamName !== null && r.teamId === null ? [r.teamName] : [])),
        ),
      ],
      rosterCount: personRows.filter((r) => r.teamName !== null).length,
      rows: rows.slice(0, previewPeopleLimit),
      duplicates: [...duplicates].map(([rowNumber, matches]) => ({
        rowNumber,
        matches: matches.map((m: { id: string; firstName: string; lastName: string }) => ({
          id: m.id,
          name: `${m.firstName} ${m.lastName}`,
        })),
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
      },
    });
  },
});
