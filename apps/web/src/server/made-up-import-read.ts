// THE WORKER'S IMPORT READ, DONE BY THE WEB APP ITSELF, ON THE MADE-UP DATABASE ONLY (step
// 2.75 fix 2, as made-up-export-build.ts does for exports, record 086). NEVER ON A REAL
// DATABASE: there the worker runs `imports.run` (apps/worker/src/jobs/import-job.ts).
//
// The made-up database lives in the web app's own memory, where no worker can reach it, so
// right after a file is uploaded the app reads that import, and only that one (S-144: no
// other job of the jobs table is run or failed by it), as the worker's job does: core's
// readFixtureImport in a transaction for the league with no account (T-226). A read twice
// does nothing (T-137). The import's job, still in the jobs table, is the made-up
// invitation turn's to settle (`handler`): it finds the import read and does nothing.
import {
  readFixtureImport,
  type ImportsTx,
  type JobHandler,
  type QueuedJob,
  type TransactionRunner,
} from '@srleagues/core';

export type MadeUpImportRead = {
  /** Reads the import just uploaded in its league, before the page answers. */
  readonly read: (leagueId: string, importId: string) => Promise<void>;
  /** The `imports.run` handler, for a made-up turn that meets the import's job. */
  readonly handler: JobHandler;
};

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function madeUpImportRead(deps: {
  readonly transaction: TransactionRunner<ImportsTx>;
}): MadeUpImportRead {
  const readNow = async (leagueId: string, importId: string, requestId: string) => {
    const context = { leagueId, accountId: null, requestId };
    await deps.transaction(context, (tx) => readFixtureImport(tx, importId.toLowerCase()));
  };
  return {
    read: (leagueId, importId) => readNow(leagueId, importId, importId),
    handler: async (job: QueuedJob) => {
      const importId = job.ids['importId'];
      if (importId === undefined || !uuidShape.test(importId)) {
        throw Object.assign(new Error('The imports.run job has no importId.'), {
          code: 'bad_job_data',
          retryable: false,
        });
      }
      await readNow(job.leagueId, importId, job.id);
    },
  };
}
