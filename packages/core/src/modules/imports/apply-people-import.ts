// Applies a previewed people-and-teams import (step 2.75): creates the teams the file names
// that the season has not got, the people, and their places on rosters, in one transaction,
// and remembers exactly what it created so undo can remove that. A row that may be someone
// already in the league is never merged silently: the admin chose on the preview whether such
// rows use the person already there or add a new one (S-281). Birth dates unlikely enough to
// ask about are asked about here too, as on People (step 2.50's review): the apply is refused
// until the admin confirms them. Under-18s follow the league's name rules like anyone added
// by hand (R-26): the people are made as create_person makes them, and the first child of an
// adult league puts "children in full" back to no (S-109).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import { putBackOnFirstChild, watchForFirstChild } from '../leagues/index.ts';
import { leagueStartingStatsLevel } from '../teams/index.ts';
import { importInArchivedSeason } from './archived-season.ts';
import {
  knownPeople,
  mayImportPeople,
  parsePeopleReport,
  possibleDuplicates,
  samePersonKey,
  unlikelyYearsOn,
  type CreatedPeople,
  type PeopleImportTx,
} from './people-import-documents.ts';
import { nameKey } from './read-people.ts';

export type ApplyPeopleImportError =
  | {
      readonly code:
        | 'import-not-found'
        | 'changed-since-read'
        | 'not-ready'
        | 'report-unreadable'
        | 'ages-unconfirmed'
        | 'birth-date-in-future';
    }
  | {
      readonly code: 'team-taken' | 'jersey-taken';
      readonly rowNumber: number;
    };

export type PeopleImportApplied = {
  readonly peopleAdded: number;
  readonly teamsAdded: number;
  readonly entriesAdded: number;
  /** Present when this was the adult league's first child and the yes went back to no. */
  readonly clearedChildrenInFull?: true;
};

/** A team's short name from its name: letters and digits joined by dashes, made unique. */
function slugOf(name: string, taken: Set<string>): string {
  const base =
    nameKey(name)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'team';
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  taken.add(slug);
  return slug;
}

export const applyPeopleImport = defineCommand({
  name: 'imports.apply_people_import',
  permission: 'people.import',
  refusedInArchivedSeason: importInArchivedSeason,
  input: z.object({
    importId: z.uuid(),
    version: z.number().int().positive(),
    /** For rows that may be someone already in the league: use that person, or add a new one. */
    duplicates: z.enum(['use-existing', 'add-new']),
    /** The admin has seen the unlikely birth dates and keeps them. */
    agesConfirmed: z.boolean(),
  }),
  allowed: async (context, input, tx: PeopleImportTx) =>
    mayImportPeople(context, tx, await tx.imports.find(input.importId), true),
  run: async ({
    context,
    input,
    tx,
    emit,
  }): Promise<Result<PeopleImportApplied, ApplyPeopleImportError>> => {
    // T-403: the league's row first, as create_person does.
    await tx.people.lockLeague();
    const found = await tx.imports.find(input.importId);
    if (found === undefined || found.kind !== 'people' || found.seasonId === null) {
      return fail({ code: 'import-not-found' });
    }
    if (found.version !== input.version) return fail({ code: 'changed-since-read' });
    if (found.status !== 'ready') return fail({ code: 'not-ready' });
    const report = parsePeopleReport(found.report);
    if (report === undefined) return fail({ code: 'report-unreadable' });
    const seasonId = found.seasonId;
    const today = await tx.people.leagueToday();
    const personRows = report.rows.filter((r) => r.lastName !== '');
    if (personRows.some((r) => r.birthDate !== null && r.birthDate > today)) {
      return fail({ code: 'birth-date-in-future' });
    }
    if (
      !input.agesConfirmed &&
      personRows.some(
        (r) => r.birthDate !== null && unlikelyYearsOn(r.birthDate, today) !== undefined,
      )
    ) {
      return fail({ code: 'ages-unconfirmed' });
    }

    // Teams: the season's own by name (capitals and marks ignored), else made now.
    const season = await tx.imports.seasonNames(seasonId);
    const teamIdOf = new Map(season.teams.map((t) => [nameKey(t.name), t.id]));
    const statsVisibility = await leagueStartingStatsLevel(tx);
    const slugs = new Set<string>();
    const created: { personIds: string[]; teamIds: string[]; entryIds: string[] } = {
      personIds: [],
      teamIds: [],
      entryIds: [],
    };
    for (const r of report.rows) {
      if (r.teamName === null || teamIdOf.has(nameKey(r.teamName))) continue;
      let made = await tx.teams.create({
        seasonId,
        divisionId: null,
        slug: slugOf(r.teamName, slugs),
        name: r.teamName,
        color: null,
        statsVisibility,
      });
      while (made === 'slug-taken') {
        made = await tx.teams.create({
          seasonId,
          divisionId: null,
          slug: slugOf(r.teamName, slugs),
          name: r.teamName,
          color: null,
          statsVisibility,
        });
      }
      if (made === 'name-taken' || made === 'lineage-taken') {
        return fail({ code: 'team-taken', rowNumber: r.rowNumber });
      }
      teamIdOf.set(nameKey(r.teamName), made);
      created.teamIds.push(made);
    }

    // People: one for all the rows of the same person in the file.
    const watching = await watchForFirstChild(tx.people);
    const duplicates = possibleDuplicates(personRows, await knownPeople(tx));
    const personOf = new Map<string, string>();
    for (const r of personRows) {
      const key = samePersonKey(r);
      let personId = personOf.get(key);
      if (personId === undefined) {
        const match = duplicates.get(r.rowNumber);
        if (match?.[0] !== undefined && input.duplicates === 'use-existing') {
          personId = match[0].id;
        } else {
          personId = await tx.people.create({
            firstName: r.firstName,
            lastName: r.lastName,
            publicName: null,
            contactEmail: null,
            birthDate: r.birthDate,
            isMinor: null,
          });
          created.personIds.push(personId);
        }
        personOf.set(key, personId);
      }
      if (r.teamName === null) continue;
      const teamId = teamIdOf.get(nameKey(r.teamName));
      if (teamId === undefined) return fail({ code: 'team-taken', rowNumber: r.rowNumber });
      const added = await tx.teams.addRosterEntry({
        teamId,
        personId,
        jerseyNumber: r.jerseyNumber,
        role: r.role,
        joinedOn: null,
      });
      // Already on that team (a person used again): nothing more to add.
      if (added === 'already-on-team') continue;
      if (added === 'jersey-taken') return fail({ code: 'jersey-taken', rowNumber: r.rowNumber });
      created.entryIds.push(added);
    }

    const document: CreatedPeople = { version: 1, ...created };
    const saved = await tx.imports.save(
      found.id,
      { status: 'applied', created: document },
      found.version,
    );
    if (saved === undefined) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'imports.apply_people_import',
      target: { type: 'import', id: found.id },
      details: {
        people: created.personIds.length,
        teams: created.teamIds.length,
        entries: created.entryIds.length,
      },
    });
    const putBack = await putBackOnFirstChild(tx.people, tx, context, emit, watching);
    return ok({
      peopleAdded: created.personIds.length,
      teamsAdded: created.teamIds.length,
      entriesAdded: created.entryIds.length,
      ...(putBack ? { clearedChildrenInFull: true as const } : {}),
    });
  },
});
