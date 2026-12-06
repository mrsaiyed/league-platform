// A content store of made-up behaviour for the tests of the transfer-only commands and the
// award rules (step 2.334, T-1032): the test gives only the store functions it needs; the
// rest of the store is absent and throws if reached. Ids are made up.
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../../command/testing/memory-transaction.ts';
import type { Grant } from '../../access/index.ts';
import type { ContentStore, ContentTx } from '../ports.ts';

export const leagueId = '01900000-0000-7000-8000-000000000001';
export const seasonId = '01900000-0000-7000-8000-000000000051';
export const ownerId = '01900000-0000-7000-8000-0000000000a1';
export const adminId = '01900000-0000-7000-8000-0000000000a2';
export const scorerId = '01900000-0000-7000-8000-0000000000a3';
export const editorId = '01900000-0000-7000-8000-0000000000a4';

export const grantOf = (accountId: string, role: Grant['role']): Grant => ({
  id: `grant-${accountId}`,
  accountId,
  role,
  scope: { type: 'league' },
  grantedByAccountId: ownerId,
  revokedAt: null,
});

export function transferWorld(
  store: Partial<ContentStore>,
  options: { readonly grants?: readonly Grant[]; readonly status?: string } = {},
) {
  const activity: { action: string; details?: unknown }[] = [];
  const db = memoryDatabase({ grants: [...(options.grants ?? [grantOf(adminId, 'admin')])] });
  const transaction = memoryTransaction(
    db,
    (s, jobs): ContentTx => ({
      jobs,
      access: {
        ownerAccountId: async () => ownerId,
        leagueStatus: async () => options.status ?? 'live',
        activeGrantsOf: async (account) => s.grants.filter((g) => g.accountId === account),
      },
      activity: {
        record: async (entry) => {
          activity.push({ action: entry.action, details: entry.details });
        },
        list: async () => [],
      },
      content: store as ContentStore,
    }),
  );
  const deps = testDeps(transaction);
  const as = (accountId: string | null) => ({ leagueId, accountId, requestId: 'r-1' });
  return { deps, as, activity };
}
