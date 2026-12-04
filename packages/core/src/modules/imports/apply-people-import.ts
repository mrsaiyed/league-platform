// Applies a previewed people-and-teams import (step 2.75): creates the teams the file names
// that the season has not got, the people, and their places on rosters, in one transaction,
// and remembers exactly what it created so undo can remove that. A row that may be someone
// already in the league is never merged by the apply itself (S-281, fix 1): each possible
// duplicate the preview showed comes with the admin's choice, the person already there (by
// id) or a new person; a missing choice is refused, and a possible duplicate the preview did
// not show (someone added since) stops the apply and asks for a new preview, naming the row.
// Birth dates unlikely enough to ask about are asked about here too, as on People (step
// 2.50's review). Under-18s follow the league's name rules like anyone added by hand
// (R-26), and the first child of an adult league puts "children in full" back to no (S-109).
// Rows of the file with one name and the same or no birth date are never merged unasked
// (S-295): each such group comes with the admin's answer, one person or different people,
// and a group with none is refused (`same-name-unconfirmed`).
// The season's roster rules apply as on adding one by hand (largest size, lock date) and a
// team that has left takes nobody new: a refused place is named, the rest is added (fix 1).
// Once applied, the report keeps no name or birth date (fix 1): counts and refusals only.
// Step 2.321: a Division column's divisions the season has not got are created (as
// create_division does, on the same store), new teams are made in theirs, and teams of the
// season are put in or moved to theirs (division-plan.ts, S-326); what was created and
// moved is remembered for undo.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import {
  childrenInFullConfirmed,
  putBackOnFirstChildCleared,
  watchForFirstChild,
} from '../leagues/index.ts';
import { leagueStartingStatsLevel, rosterRuleRefusal } from '../teams/index.ts';
import { importInArchivedSeason } from './archived-season.ts';
import { planDivisions } from './division-plan.ts';
import {
  knownPeople,
  mayImportPeople,
  parsePeopleReport,
  possibleDuplicates,
  sameInFileGroups,
  samePersonKey,
  unlikelyYearsOn,
  withoutRows,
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
      readonly code:
        | 'team-taken'
        | 'team-not-found'
        /** A division of the file could not be made or a team not moved: it changed since. */
        | 'divisions-changed'
        | 'jersey-taken'
        /** A possible duplicate the preview showed has no choice. */
        | 'duplicate-unchosen'
        /** The possible duplicates differ from the preview's: a new preview is needed. */
        | 'duplicates-changed'
        /** Rows of one name in the file, not yet answered "one person" or "different people". */
        | 'same-name-unconfirmed'
        /** Rows answered "one person" took differing choices of who they are. */
        | 'same-name-choices-differ';
      readonly rowNumber: number;
    };

/** A row whose place on a roster a roster rule refused: the person is added, not placed. */
export type RefusedPlace = {
  readonly rowNumber: number;
  readonly code: 'roster-full' | 'roster-locked' | 'team-left' | 'team-has-games';
};

export type PeopleImportApplied = {
  readonly peopleAdded: number;
  readonly teamsAdded: number;
  readonly entriesAdded: number;
  /** Step 2.321: divisions created, and teams of the season put in or moved to one. */
  readonly divisionsAdded: number;
  readonly teamsMoved: number;
  readonly refused: readonly RefusedPlace[];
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
    /** The rows the preview showed as possible duplicates. */
    shownDuplicates: z.array(z.number().int()).max(5000),
    /** For each: the person already there (their id) or a new one. */
    duplicates: z
      .array(
        z.strictObject({ rowNumber: z.number().int(), personId: z.uuid().or(z.literal('new')) }),
      )
      .max(5000),
    /** The admin has seen the unlikely birth dates and keeps them. */
    agesConfirmed: z.boolean(),
    /**
     * Each group of rows of one name in the file (S-295), by its first row: one person, or
     * different people (one per row). A group with no answer is refused.
     */
    sameInFile: z
      .array(z.strictObject({ rowNumber: z.number().int(), onePerson: z.boolean() }))
      .max(5000)
      .default([]),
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
    // A preview past its lifetime has lost its rows (fix 1): it is never applied.
    await tx.peopleImport.eraseOldPreviews();
    const found = await tx.imports.find(input.importId);
    if (found === undefined || found.kind !== 'people' || found.seasonId === null) {
      return fail({ code: 'import-not-found' });
    }
    if (found.version !== input.version) return fail({ code: 'changed-since-read' });
    if (found.status !== 'ready') return fail({ code: 'not-ready' });
    const report = parsePeopleReport(found.report);
    if (report === undefined || report.expired === true) return fail({ code: 'report-unreadable' });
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
    // Step 2.321: the divisions, read now; the missing ones made at the top, after the others.
    const plan = await planDivisions(tx, seasonId, report.rows);
    const divisionIdOf = new Map<string, string>();
    const divisionIds: string[] = [];
    if (plan.divisionsToCreate.length > 0) {
      const topLevel = (await tx.divisions.list(seasonId)).filter(
        (d) => d.parentDivisionId === null,
      );
      let sort = topLevel.reduce((next, d) => Math.max(next, d.sort + 1), 0);
      for (const name of plan.divisionsToCreate) {
        const made = await tx.divisions.create({
          seasonId,
          parentDivisionId: null,
          name,
          color: null,
          sort: Math.min(sort, 100000),
        });
        const rowNumber =
          plan.placements.find((p) => nameKey(p.divisionName) === nameKey(name))?.rowNumber ?? 0;
        if (made === 'name-taken') return fail({ code: 'divisions-changed', rowNumber });
        divisionIdOf.set(nameKey(name), made);
        divisionIds.push(made);
        sort += 1;
      }
    }
    const placementOf = new Map(plan.placements.map((p) => [nameKey(p.teamName), p]));
    const divisionFor = async (teamName: string): Promise<string | null | false> => {
      const placement = placementOf.get(nameKey(teamName));
      if (placement === undefined) return null;
      const id = placement.divisionId ?? divisionIdOf.get(nameKey(placement.divisionName));
      if (id === undefined) return null;
      // T-780: held shared, so a remove of the division waits or is waited for.
      if (placement.divisionId !== null && !(await tx.teams.lockDivisionShared(id))) return false;
      return id;
    };
    for (const r of report.rows) {
      if (r.teamName === null || teamIdOf.has(nameKey(r.teamName))) continue;
      const divisionId = await divisionFor(r.teamName);
      if (divisionId === false) return fail({ code: 'divisions-changed', rowNumber: r.rowNumber });
      let made = await tx.teams.create({
        seasonId,
        divisionId,
        slug: slugOf(r.teamName, slugs),
        name: r.teamName,
        color: null,
        statsVisibility,
      });
      while (made === 'slug-taken') {
        made = await tx.teams.create({
          seasonId,
          divisionId,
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
    // Teams of the season put in a division, or moved from another while they have no games.
    const movedTeams: { teamId: string; fromDivisionId: string | null; version: number }[] = [];
    for (const p of plan.placements) {
      if (p.teamId === null || p.teamVersion === null) continue;
      if (p.change !== 'placed' && p.change !== 'moved') continue;
      const divisionId = await divisionFor(p.teamName);
      const team = await tx.teams.find(p.teamId);
      if (divisionId === false || divisionId === null || team === undefined) {
        return fail({ code: 'divisions-changed', rowNumber: p.rowNumber });
      }
      const version = await tx.teams.update(p.teamId, { divisionId }, p.teamVersion);
      if (typeof version !== 'number') {
        return fail({ code: 'divisions-changed', rowNumber: p.rowNumber });
      }
      movedTeams.push({ teamId: p.teamId, fromDivisionId: team.divisionId, version });
    }

    // People: one for all the rows of the same person in the file.
    const watching = await watchForFirstChild(tx.people);
    const duplicates = possibleDuplicates(personRows, await knownPeople(tx, seasonId));
    const shown = new Set(input.shownDuplicates);
    const choiceOf = new Map(input.duplicates.map((c) => [c.rowNumber, c.personId]));
    for (const [rowNumber, matches] of duplicates) {
      if (!shown.has(rowNumber)) return fail({ code: 'duplicates-changed', rowNumber });
      const choice = choiceOf.get(rowNumber);
      if (choice === undefined) return fail({ code: 'duplicate-unchosen', rowNumber });
      if (choice !== 'new' && !matches.some((m) => m.id === choice)) {
        return fail({ code: 'duplicates-changed', rowNumber });
      }
    }
    for (const rowNumber of shown) {
      if (!duplicates.has(rowNumber) && choiceOf.get(rowNumber) !== 'new') {
        return fail({ code: 'duplicates-changed', rowNumber });
      }
    }
    // S-295: rows of one name in the file are one person only when the admin says so; rows
    // said to be one person take one choice, never settled by the first row's (fix 3, M4).
    const answerOf = new Map(input.sameInFile.map((a) => [a.rowNumber, a.onePerson]));
    const apart = new Set<number>();
    for (const group of sameInFileGroups(personRows)) {
      const firstRow = group[0]?.rowNumber ?? 0;
      const onePerson = answerOf.get(firstRow);
      if (onePerson === undefined) {
        return fail({ code: 'same-name-unconfirmed', rowNumber: firstRow });
      }
      if (!onePerson) {
        for (const r of group) apart.add(r.rowNumber);
        continue;
      }
      const first = choiceOf.get(firstRow);
      const differs = group.find((r) => choiceOf.get(r.rowNumber) !== first);
      if (differs !== undefined) {
        return fail({ code: 'same-name-choices-differ', rowNumber: differs.rowNumber });
      }
    }
    const refused: RefusedPlace[] = plan.refused.map((r) => ({
      rowNumber: r.rowNumber,
      code: r.code,
    }));
    const leftTeams = new Map<string, boolean>();
    const personOf = new Map<string, string>();
    for (const r of personRows) {
      const key = apart.has(r.rowNumber) ? `row ${r.rowNumber}` : samePersonKey(r);
      let personId = personOf.get(key);
      if (personId === undefined) {
        const choice = duplicates.has(r.rowNumber) ? choiceOf.get(r.rowNumber) : undefined;
        if (choice !== undefined && choice !== 'new') {
          personId = choice;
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
      if (teamId === undefined) return fail({ code: 'team-not-found', rowNumber: r.rowNumber });
      // As on adding one by hand (add-to-roster.ts): a team that has left takes nobody new,
      // and the season's largest size and lock date apply.
      let left = leftTeams.get(teamId);
      if (left === undefined) {
        left = (await tx.teams.find(teamId))?.left === true;
        leftTeams.set(teamId, left);
      }
      if (left) {
        refused.push({ rowNumber: r.rowNumber, code: 'team-left' });
        continue;
      }
      const rule = await rosterRuleRefusal(context, tx, seasonId, {
        teamId,
        grows: r.role !== 'coach',
      });
      if (rule !== undefined) {
        refused.push({ rowNumber: r.rowNumber, code: rule.code });
        continue;
      }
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

    // What the first child cleared, kept as saved so that undo can write it back (fix 2).
    const cleared = await putBackOnFirstChildCleared(tx.people, tx, context, emit, watching);
    const putBack = cleared.some((c) => c.key === childrenInFullConfirmed.key);
    const document: CreatedPeople = {
      version: 1,
      ...created,
      refused,
      ...(divisionIds.length > 0 ? { divisionIds } : {}),
      ...(movedTeams.length > 0 ? { movedTeams } : {}),
      ...(putBack ? { clearedChildrenInFull: true as const } : {}),
      ...(cleared.length > 0
        ? { clearedSettings: cleared.map((c) => ({ key: c.key, document: { ...c.document } })) }
        : {}),
    };
    const saved = await tx.imports.save(
      found.id,
      { status: 'applied', created: document, report: withoutRows(report) },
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
        divisions: divisionIds.length,
        moved: movedTeams.length,
      },
    });
    return ok({
      peopleAdded: created.personIds.length,
      teamsAdded: created.teamIds.length,
      entriesAdded: created.entryIds.length,
      divisionsAdded: divisionIds.length,
      teamsMoved: movedTeams.length,
      refused,
      ...(putBack ? { clearedChildrenInFull: true as const } : {}),
    });
  },
});
