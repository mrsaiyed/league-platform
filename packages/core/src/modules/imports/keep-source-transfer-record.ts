// Keeps what a source transfer did not bring (step 2.288, T-941): the media rows (names and
// links only), the old site's text keys and the reader's count of every table, as the
// transfer's record, an import of kind `source-transfer`, made applied. For the source
// transfer only: no website file names it (fixed-id-internal.test.ts), so no person's form
// reaches it. Each run that writes keeps a record of its own.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import { maxReportBytes } from './import-documents.ts';
import { mayImportInto } from './policy.ts';
import type { ImportsTx } from './ports.ts';

export type KeepSourceTransferRecordError = {
  readonly code: 'no-account' | 'record-too-large';
};

export const keepSourceTransferRecord = defineCommand({
  name: 'imports.keep_source_transfer_record',
  permission: 'people.import',
  input: z.object({
    fileName: z.string().trim().min(1).max(255).nullable(),
    record: z.looseObject({ version: z.literal(1) }),
  }),
  allowed: (context, _input, tx: ImportsTx) => mayImportInto(context, tx, 'people.import', null),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ recordId: string }, KeepSourceTransferRecordError>> => {
    if (context.accountId === null) return fail({ code: 'no-account' });
    if (new TextEncoder().encode(JSON.stringify(input.record)).length > maxReportBytes) {
      return fail({ code: 'record-too-large' });
    }
    const recordId = await tx.imports.insertSourceTransferRecord({
      accountId: context.accountId,
      fileName: input.fileName,
      record: input.record,
    });
    await recordActivity(tx, context, {
      action: 'imports.keep_source_transfer_record',
      target: { type: 'import', id: recordId },
      details: {},
    });
    return ok({ recordId });
  },
});
