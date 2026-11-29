// The `exports.build` job (step 2.132): it runs in the job's own league, for nobody, with
// the clock it is given, and refuses ids that are not an export's. The real stores build an
// export against two leagues in packages/database (exports-store.test.ts).
import type { ExportsTx, QueuedJob, TransactionRunner } from '@srleagues/core';
import { createPageCacheOff } from '@srleagues/providers';
import { describe, expect, it } from 'vitest';
import { runExportBuild } from './export-job.ts';
import { jobHandlers } from './job-handlers.ts';

const exportId = '01900000-0000-7000-8000-0000000000e1';

function world() {
  const seen: { leagueId: string; accountId: string | null; exportId: string }[] = [];
  const transaction: TransactionRunner<ExportsTx> = async (context, work) => {
    const tx = {
      exports: {
        list: async () => [],
        listExpired: async () => [],
        lockForBuild: async () => {},
        find: async (id: string) => {
          seen.push({ leagueId: context.leagueId, accountId: context.accountId, exportId: id });
          return undefined;
        },
      },
    } as unknown as ExportsTx;
    return work(tx);
  };
  const job = (ids: Record<string, string>): QueuedJob => ({
    id: '01900000-0000-7000-8000-0000000000f1',
    type: 'exports.build',
    leagueId: '01900000-0000-7000-8000-000000000001',
    ids,
    attempt: 1,
  });
  return { seen, transaction, job };
}

describe('the exports.build job', () => {
  it("builds the job's export in the job's own league, for nobody", async () => {
    const { seen, transaction, job } = world();
    const notFound: string[] = [];
    const handler = runExportBuild({
      transaction,
      now: () => new Date('2026-11-29T10:00:00Z'),
      onNotFound: (jobId) => notFound.push(jobId),
    });
    await handler(job({ exportId: exportId.toUpperCase() }));
    expect(seen).toEqual([
      { leagueId: '01900000-0000-7000-8000-000000000001', accountId: null, exportId },
    ]);
    // S-144: the export is not in this league, so one line says so, by the job's id.
    expect(notFound).toEqual(['01900000-0000-7000-8000-0000000000f1']);
  });

  it('refuses a job with no export id, for good', async () => {
    const { seen, transaction, job } = world();
    const handler = runExportBuild({ transaction, now: () => new Date() });
    await expect(handler(job({}))).rejects.toMatchObject({
      code: 'bad_job_data',
      retryable: false,
    });
    await expect(handler(job({ exportId: 'not-an-id' }))).rejects.toMatchObject({
      code: 'bad_job_data',
    });
    expect(seen).toEqual([]);
  });

  it('is offered only when the worker is given the exports transaction', () => {
    const { transaction } = world();
    const base = {
      pageCache: createPageCacheOff(),
      transaction: (async () => undefined) as never,
      email: { send: async () => {} } as never,
      deletedLeague: { isDeleted: async () => false, onSkipped: () => {} },
      siteOrigin: 'http://localhost',
      sendingAddress: 'league@example.invalid',
    };
    expect(Object.keys(jobHandlers(base))).not.toContain('exports.build');
    expect(
      Object.keys(jobHandlers({ ...base, exports: { transaction, now: () => new Date() } })),
    ).toContain('exports.build');
  });
});
