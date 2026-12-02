// Undoes an applied people-and-teams import (step 2.75, O-4): removes exactly the people,
// teams and roster places it created, while none of them has changed since. A person fixed on
// People, moved to the bin, put on another team or given a game; a team renamed, binned or
// given a game or another player: any of these and nothing is removed, and the admin is told
// to tidy by hand (removing exactly what the import made is only certain while it is as made).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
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
  /**
   * The apply had put "children in full" back to no (S-109). Undo does not say yes again
   * for the admin: League settings asks for the privacy choices, and the admin answers.
   */
  readonly childrenInFullWasCleared: boolean;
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
    if ((await tx.peopleImport.removeImported(created)) === 'changed') {
      return fail({ code: 'people-changed' });
    }
    if ((await tx.imports.save(found.id, { status: 'undone' }, found.version)) === undefined) {
      return fail({ code: 'changed-since-read' });
    }
    await recordActivity(tx, context, {
      action: 'imports.undo_people_import',
      target: { type: 'import', id: found.id },
      details: { people: created.personIds.length, teams: created.teamIds.length },
    });
    return ok({
      peopleRemoved: created.personIds.length,
      teamsRemoved: created.teamIds.length,
      childrenInFullWasCleared: created.clearedChildrenInFull === true,
    });
  },
});
