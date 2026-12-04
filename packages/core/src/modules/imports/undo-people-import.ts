// Undoes an applied people-and-teams import (step 2.75, O-4): removes exactly the people,
// teams and roster places it created, while none of them has changed since. A person fixed on
// People, moved to the bin, put on another team or given a game; a team renamed, binned or
// given a game or another player: any of these and nothing is removed, and the admin is told
// to tidy by hand (removing exactly what the import made is only certain while it is as made).
// What the apply cleared when it recorded the league's first child ("children in full", a
// saved "full names", S-109) is written back as it was, once no child is left and while the
// admin has saved nothing of their own since (step 2.75 fix 2, S-281).
// Step 2.321: teams the apply put in or moved to a division go back where they were, and the
// divisions it created go to the bin (as remove_division does), while none of them has
// changed since: a team saved since, a division renamed or given another team or a division
// under it, and nothing is undone.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import { childrenInFullConfirmed, restoreClearedSettings } from '../leagues/index.ts';
import { importInArchivedSeason } from './archived-season.ts';
import {
  mayImportPeople,
  parseCreatedPeople,
  type PeopleImportTx,
} from './people-import-documents.ts';

export type UndoPeopleImportError = {
  readonly code:
    | 'import-not-found'
    | 'changed-since-read'
    | 'not-applied'
    | 'record-unreadable'
    | 'people-changed';
};

export type PeopleImportUndone = {
  readonly peopleRemoved: number;
  readonly teamsRemoved: number;
  /** Step 2.321: divisions the import created, now in the bin, and teams put back. */
  readonly divisionsRemoved: number;
  readonly teamsPutBack: number;
  /**
   * The apply had put "children in full" back to no (S-109) and it is still no: a child is
   * still recorded, or the admin saved a value since. League settings asks, the admin answers.
   */
  readonly childrenInFullWasCleared: boolean;
  /** The apply had put "children in full" back to no, and the undo wrote the yes back. */
  readonly childrenInFullPutBack: boolean;
};

export const undoPeopleImport = defineCommand({
  name: 'imports.undo_people_import',
  permission: 'people.import',
  refusedInArchivedSeason: importInArchivedSeason,
  input: z.object({ importId: z.uuid(), version: z.number().int().positive() }),
  allowed: async (context, input, tx: PeopleImportTx) =>
    mayImportPeople(context, tx, await tx.imports.find(input.importId), true),
  run: async ({
    context,
    input,
    tx,
    emit,
  }): Promise<Result<PeopleImportUndone, UndoPeopleImportError>> => {
    await tx.people.lockLeague();
    const found = await tx.imports.find(input.importId);
    if (found === undefined || found.kind !== 'people' || found.seasonId === null) {
      return fail({ code: 'import-not-found' });
    }
    if (found.version !== input.version) return fail({ code: 'changed-since-read' });
    if (found.status !== 'applied') return fail({ code: 'not-applied' });
    const created = parseCreatedPeople(found.created);
    if (created === undefined) return fail({ code: 'record-unreadable' });
    // Step 2.321: each moved team as the apply left it, else nothing is undone.
    for (const moved of created.movedTeams ?? []) {
      const team = await tx.teams.find(moved.teamId);
      if (team === undefined || team.binned || team.version !== moved.version) {
        return fail({ code: 'people-changed' });
      }
    }
    if ((await tx.peopleImport.removeImported(created)) === 'changed') {
      return fail({ code: 'people-changed' });
    }
    // A failure from here rolls back the removal above with the rest of the transaction.
    for (const moved of created.movedTeams ?? []) {
      const change = { divisionId: moved.fromDivisionId };
      if (typeof (await tx.teams.update(moved.teamId, change, moved.version)) !== 'number') {
        return fail({ code: 'people-changed' });
      }
    }
    for (const divisionId of created.divisionIds ?? []) {
      // T-780: the division's row first, as remove_division holds it.
      await tx.divisions.lockToBin(divisionId);
      const division = await tx.divisions.find(divisionId);
      if (
        division === undefined ||
        division.binned ||
        division.version !== 1 ||
        (await tx.divisions.hasLiveSubdivisions(divisionId)) ||
        (await tx.divisions.hasLiveTeams(divisionId)) ||
        (await tx.divisions.setBinned(divisionId, true)) !== true
      ) {
        return fail({ code: 'people-changed' });
      }
    }
    if ((await tx.imports.save(found.id, { status: 'undone' }, found.version)) === undefined) {
      return fail({ code: 'changed-since-read' });
    }
    const restored = await restoreClearedSettings(
      tx.people,
      tx,
      context,
      emit,
      (created.clearedSettings ?? []).map((c) => ({
        key: c.key,
        document: { version: c.document.version, value: c.document.value },
      })),
    );
    const putBack = restored.includes(childrenInFullConfirmed.key);
    await recordActivity(tx, context, {
      action: 'imports.undo_people_import',
      target: { type: 'import', id: found.id },
      details: {
        people: created.personIds.length,
        teams: created.teamIds.length,
        divisions: created.divisionIds?.length ?? 0,
      },
    });
    return ok({
      peopleRemoved: created.personIds.length,
      teamsRemoved: created.teamIds.length,
      divisionsRemoved: created.divisionIds?.length ?? 0,
      teamsPutBack: created.movedTeams?.length ?? 0,
      childrenInFullWasCleared: created.clearedChildrenInFull === true && !putBack,
      childrenInFullPutBack: putBack,
    });
  },
});
