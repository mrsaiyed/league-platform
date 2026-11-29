// The `bin.empty` job (step 2.76, T-51, T-63): one league's step, run with the clock it
// is given. On a stand-in for the bin; the real stores run it against two leagues in
// packages/database (bin-commands.test.ts).
import type { BinCounts, BinTx, ExportsTx, QueuedJob, TransactionRunner } from '@srleagues/core';
import { createPageCacheOff } from '@srleagues/providers';
import { describe, expect, it } from 'vitest';
import { runBinEmptying } from './bin-job.ts';
import { jobHandlers } from './job-handlers.ts';

const day = 24 * 60 * 60 * 1000;
const none: BinCounts = {
  adjustments: 0,
  games: 0,
  courts: 0,
  venues: 0,
  teams: 0,
  divisions: 0,
  people: 0,
};

function world(purgeFails = false, deletedPurgeFailsFor: string | null = null) {
  const seen: { leagueId: string; accountId: string | null; cutoff: Date }[] = [];
  const activity: string[] = [];
  const transaction: TransactionRunner<BinTx> = async (context, work) => {
    const tx = {
      bin: {
        purgeDeletedLeague: async () => {
          if (context.leagueId === deletedPurgeFailsFor) {
            throw new Error('made-up deleted-league purge failure');
          }
          return false;
        },
        purge: async (cutoff: Date) => {
          if (purgeFails) throw new Error('made-up purge failure');
          seen.push({ leagueId: context.leagueId, accountId: context.accountId, cutoff });
          return { ...none, teams: 1 };
        },
      },
      activity: { record: async (entry: { action: string }) => void activity.push(entry.action) },
    } as unknown as BinTx;
    return work(tx);
  };
  // The league's exports after the bin (T-587): which league, and the clock they expire by.
  const expired: { leagueId: string; accountId: string | null; now: Date }[] = [];
  const exportsTransaction: TransactionRunner<ExportsTx> = async (context, work) => {
    const tx = {
      exports: {
        listExpired: async (now: Date) => {
          expired.push({ leagueId: context.leagueId, accountId: context.accountId, now });
          return [];
        },
        save: async () => undefined,
      },
    } as unknown as ExportsTx;
    return work(tx);
  };
  const job = (leagueId: string): QueuedJob => ({
    id: '01900000-0000-7000-8000-0000000000f1',
    type: 'bin.empty',
    leagueId,
    ids: {},
    attempt: 1,
  });
  return { seen, activity, transaction, expired, exportsTransaction, job };
}

describe('the bin.empty job', () => {
  it("runs in the job's own league, for nobody, 30 days before the clock", async () => {
    const { seen, activity, transaction, expired, exportsTransaction, job } = world();
    const now = new Date('2026-06-30T12:00:00.000Z');
    const handler = runBinEmptying({ transaction, exportsTransaction, now: () => now });
    await handler(job('01900000-0000-7000-8000-000000000001'));
    await handler(job('01900000-0000-7000-8000-000000000002'));
    expect(seen).toEqual([
      {
        leagueId: '01900000-0000-7000-8000-000000000001',
        accountId: null,
        cutoff: new Date(now.getTime() - 30 * day),
      },
      {
        leagueId: '01900000-0000-7000-8000-000000000002',
        accountId: null,
        cutoff: new Date(now.getTime() - 30 * day),
      },
    ]);
    expect(activity).toEqual(['leagues.empty_bin', 'leagues.empty_bin']);
    // Then each league's exports past their 24 hours, in that league, by the same clock.
    expect(expired).toEqual([
      { leagueId: '01900000-0000-7000-8000-000000000001', accountId: null, now },
      { leagueId: '01900000-0000-7000-8000-000000000002', accountId: null, now },
    ]);
  });

  it('empties the bin and expires the exports of every league when one deleted league fails to erase', async () => {
    const failing = '01900000-0000-7000-8000-000000000001';
    const other = '01900000-0000-7000-8000-000000000002';
    const { seen, expired, transaction, exportsTransaction, job } = world(false, failing);
    const now = new Date('2026-06-30T12:00:00.000Z');
    const handler = runBinEmptying({ transaction, exportsTransaction, now: () => now });
    // The failing league's job fails with its own error, once (one line in the queue's log)…
    await expect(handler(job(failing))).rejects.toThrow('made-up deleted-league purge failure');
    // …and the next league's job runs as ever.
    await handler(job(other));
    const cutoff = new Date(now.getTime() - 30 * day);
    expect(seen).toEqual([
      { leagueId: failing, accountId: null, cutoff },
      { leagueId: other, accountId: null, cutoff },
    ]);
    expect(expired).toEqual([
      { leagueId: failing, accountId: null, now },
      { leagueId: other, accountId: null, now },
    ]);
  });

  it("still expires the league's exports when its bin fails to empty, then fails the job", async () => {
    const { seen, expired, transaction, exportsTransaction, job } = world(true);
    const now = new Date('2026-06-30T12:00:00.000Z');
    const handler = runBinEmptying({ transaction, exportsTransaction, now: () => now });
    await expect(handler(job('01900000-0000-7000-8000-000000000001'))).rejects.toThrow(
      'made-up purge failure',
    );
    expect(seen).toEqual([]);
    expect(expired).toEqual([
      { leagueId: '01900000-0000-7000-8000-000000000001', accountId: null, now },
    ]);
  });

  it('is offered only when the worker is given the bin', () => {
    const { transaction, exportsTransaction } = world();
    const base = {
      transaction: (async () => undefined) as never,
      email: { send: async () => undefined } as never,
      deletedLeague: { isDeleted: async () => false, onSkipped: () => {} },
      siteOrigin: 'https://example.test',
      sendingAddress: 'a@example.test',
      pageCache: createPageCacheOff(),
    };
    expect(Object.keys(jobHandlers(base))).not.toContain('bin.empty');
    expect(
      Object.keys(
        jobHandlers({
          ...base,
          bin: { transaction, exportsTransaction, now: () => new Date(0) },
        }),
      ),
    ).toContain('bin.empty');
  });
});
