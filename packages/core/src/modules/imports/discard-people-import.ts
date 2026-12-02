// Gives up on a people-and-teams upload that is stuck `reading` (T-80), as
// discard-fixture-import.ts does for fixtures: the uploaded text, names and birth dates with
// it, is replaced by an empty failed people report. Its own command since step 2.296, so that
// it names the people import's own permission and is decided by who may import people.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import { mayImportPeople } from './people-import-documents.ts';
import type { ImportsTx } from './ports.ts';
import { discardUnreadImport } from './read-fixture-import.ts';

export type DiscardPeopleImportError = { readonly code: 'import-not-found' | 'not-reading' };

export const discardPeopleImport = defineCommand({
  name: 'imports.discard_people_import',
  permission: 'people.import',
  input: z.object({ importId: z.uuid() }),
  allowed: async (context, input, tx: ImportsTx) => {
    const found = await tx.imports.find(input.importId);
    return mayImportPeople(context, tx, found, true);
  },
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<Record<string, never>, DiscardPeopleImportError>> => {
    const found = await tx.imports.find(input.importId);
    if (found === undefined || found.kind !== 'people') return fail({ code: 'import-not-found' });
    if (!(await discardUnreadImport(tx, found.id))) return fail({ code: 'not-reading' });
    await recordActivity(tx, context, {
      action: 'imports.discard_people_import',
      target: { type: 'import', id: found.id },
    });
    return ok({});
  },
});
