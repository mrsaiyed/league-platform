// The two-league harness's cases for a source transfer's record (step 2.288, T-941): its
// query, its store method and its command, run in one league, kept in that league only,
// never readable from the other. Imported by isolation-cases.test-helper.ts. The target
// holds a record of its own (arranged in its own fence), beside which each run keeps one
// with its own account and reads it back: the run's league is the only thing that keeps
// the record out of the target, and the read must find the run's own record, not the
// target's.
import { randomUUID } from 'node:crypto';
import { keepSourceTransferRecord } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { findImport, insertSourceTransferRecord } from '../queries/index.ts';
import { importsStore } from '../stores/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import { harnessNow, type LeagueRecords } from './two-leagues.test-helper.ts';

const record = { version: 1 as const, media: [], textKeys: [], tables: [] };

/** The target's own record, a fixed id (arranged). */
const targetsRecord = '7a1e0000-0000-4000-8000-0000000002f8';

/** In the target's league, as a source transfer keeps it: a record, every value fixed. */
async function recordInTarget(scope: LeagueScope, target: LeagueRecords) {
  const at = new Date(harnessNow).toISOString();
  await sql`insert into imports (id, league_id, season_id, kind, status, account_id, file_name,
      report, applied_at, created_at, updated_at)
    values (${targetsRecord}, ${scope.leagueId}, null, 'source-transfer', 'applied',
      ${target.ownerId}, 'target_hand_over.json',
      ${JSON.stringify({ ...record, textKeys: ['about_text'] })}::jsonb, ${at}, ${at}, ${at})`.execute(
    transactionOf(scope),
  );
}

/** The run's own account: the scope's, or one that is no one's where it has none. */
const ownAccount = (scope: LeagueScope) => scope.accountId ?? randomUUID();

registerIsolationCase({
  subject: insertSourceTransferRecord,
  name: "keep a source transfer's record beside the target's, then read it back",
  arrange: recordInTarget,
  run: async (scope) => {
    const id = await insertSourceTransferRecord(scope, {
      accountId: ownAccount(scope),
      fileName: 'hand_over.json',
      record,
    });
    return [id, await findImport(scope, id)];
  },
});

registerIsolationCase({
  subject: importsStore,
  name: "keep a source transfer's record through the imports store beside the target's",
  arrange: recordInTarget,
  run: async (scope) => {
    const store = importsStore(scope);
    const id = await store.insertSourceTransferRecord({
      accountId: ownAccount(scope),
      fileName: null,
      record,
    });
    return [id, await store.find(id)];
  },
});

registerCommandCase(keepSourceTransferRecord, harnessTx, {
  name: "keep a source transfer's record as a transfer",
  input: () => ({ fileName: 'hand_over.json', record }),
});
