// The two-league harness's cases for a source transfer's record (step 2.288, T-941): its
// query, its store method and its command, run in one league, kept in that league only,
// never readable from the other. Imported by isolation-cases.test-helper.ts.
import { keepSourceTransferRecord } from '@srleagues/core';
import { findImport, insertSourceTransferRecord } from '../queries/index.ts';
import { importsStore } from '../stores/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

const record = { version: 1 as const, media: [], textKeys: [], tables: [] };

registerIsolationCase({
  subject: insertSourceTransferRecord,
  name: "keep a source transfer's record, then read it back as the target's import",
  run: async (scope, target) => {
    const id = await insertSourceTransferRecord(scope, {
      accountId: target.ownerId,
      fileName: 'hand_over.json',
      record,
    });
    return [id, await findImport(scope, id)];
  },
});

registerIsolationCase({
  subject: importsStore,
  name: "keep a source transfer's record through the imports store",
  run: async (scope, target) =>
    importsStore(scope).insertSourceTransferRecord({
      accountId: target.ownerId,
      fileName: null,
      record,
    }),
});

registerCommandCase(keepSourceTransferRecord, harnessTx, {
  name: "keep a source transfer's record as a transfer",
  input: () => ({ fileName: 'hand_over.json', record }),
});
