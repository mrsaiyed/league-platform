// Starts a people-and-teams import (step 2.75): as a fixtures import (start-fixture-import.ts),
// the file is checked for size, an `imports` row of kind `people` is made in `reading`, and
// the worker's job that reads it is recorded in the same transaction (T-130, T-80).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import { seasonArchivedForImport } from './archived-season.ts';
import { maxReportBytes } from './import-documents.ts';
import { mayImportPeople } from './people-import-documents.ts';
import type { ImportsTx } from './ports.ts';
import { importsRunJob } from './read-fixture-import.ts';
import { fixtureFileLimits } from './read-fixtures.ts';

export type StartPeopleImportError = {
  readonly code: 'season-not-found' | 'file-too-large' | 'no-account';
};

export const startPeopleImport = defineCommand({
  name: 'imports.start_people_import',
  permission: 'people.import',
  refusedInArchivedSeason: seasonArchivedForImport,
  input: z.object({
    seasonId: z.uuid(),
    fileName: z.string().trim().min(1).max(255).nullable(),
    fileText: z.string().min(1),
  }),
  allowed: (context, _input, tx: ImportsTx) => mayImportPeople(context, tx, undefined, true),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ importId: string }, StartPeopleImportError>> => {
    if (context.accountId === null) return fail({ code: 'no-account' });
    if (
      input.fileText.length > fixtureFileLimits.maxCharacters ||
      new TextEncoder().encode(JSON.stringify(input.fileText)).length > maxReportBytes
    ) {
      return fail({ code: 'file-too-large' });
    }
    const started = await tx.imports.insert({
      seasonId: input.seasonId,
      kind: 'people',
      accountId: context.accountId,
      fileName: input.fileName,
      report: { version: 1, upload: input.fileText },
    });
    if (started === 'no-season') return fail({ code: 'season-not-found' });
    await tx.jobs.enqueue({
      type: importsRunJob,
      leagueId: context.leagueId,
      ids: { importId: started.id },
      dedupeKey: started.id,
    });
    await recordActivity(tx, context, {
      action: 'imports.start_people_import',
      target: { type: 'import', id: started.id },
    });
    return ok({ importId: started.id });
  },
});
