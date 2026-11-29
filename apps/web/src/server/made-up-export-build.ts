// THE WORKER'S EXPORT BUILD, DONE BY THE WEB APP ITSELF, ON THE MADE-UP DATABASE ONLY (step
// 2.132, as made-up-invitation-mail.ts does for invitations, record 086). NEVER ON A REAL
// DATABASE: there the worker runs `exports.build` (apps/worker/src/jobs/export-job.ts).
//
// The made-up database lives in the web app's own memory, where no worker can reach it, so
// right after an export is asked for, the due `exports.build` jobs of the jobs table are
// run through the queue the worker uses in local work (the table queue), as the worker's
// job does: core's buildLeagueExport in a transaction for the job's league with no account.
import {
  buildLeagueExport,
  exportsBuildJob,
  type ExportsTx,
  type JobHandlers,
  type QueuedJob,
  type TransactionRunner,
} from '@srleagues/core';

export type MadeUpExportBuildDeps = {
  readonly transaction: TransactionRunner<ExportsTx>;
  readonly now: () => Date;
  /** Runs every due job of the jobs table with these handlers (the table queue's runDue). */
  readonly runDue: (handlers: JobHandlers) => Promise<number>;
};

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function madeUpExportBuild(deps: MadeUpExportBuildDeps): () => Promise<void> {
  const handler = async (job: QueuedJob) => {
    const exportId = job.ids['exportId'];
    if (exportId === undefined || !uuidShape.test(exportId)) {
      throw Object.assign(new Error('The exports.build job has no exportId.'), {
        code: 'bad_job_data',
        retryable: false,
      });
    }
    const context = { leagueId: job.leagueId, accountId: null, requestId: job.id };
    await deps.transaction(context, (tx) =>
      buildLeagueExport(tx, exportId.toLowerCase(), deps.now()),
    );
  };
  return async () => {
    await deps.runDue({ [exportsBuildJob]: handler });
  };
}
