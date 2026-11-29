// THE WORKER'S EXPORT BUILD, DONE BY THE WEB APP ITSELF, ON THE MADE-UP DATABASE ONLY (step
// 2.132, as made-up-invitation-mail.ts does for invitations, record 086). NEVER ON A REAL
// DATABASE: there the worker runs `exports.build` (apps/worker/src/jobs/export-job.ts).
//
// The made-up database lives in the web app's own memory, where no worker can reach it, so
// right after an export is asked for, the app builds that export, and only that one (S-144:
// no other job of the jobs table is run or failed by it), as the worker's job does: core's
// buildLeagueExport in a transaction for the league with no account. `delayMs` (the
// LOCAL_EXPORT_DELAY_MS setting, local and test only) puts the build that long after the
// answer, so a browser test sees the page arrive "preparing" and turn "ready" by itself.
// The export's job, still in the jobs table, is the made-up invitation turn's to settle
// (`handler`): it finds the export ready and does nothing.
import {
  buildLeagueExport,
  type ExportsTx,
  type JobHandler,
  type QueuedJob,
  type TransactionRunner,
} from '@srleagues/core';

export type MadeUpExportBuildDeps = {
  readonly transaction: TransactionRunner<ExportsTx>;
  readonly now: () => Date;
  /** Milliseconds between the request and the build; 0 builds before the page answers. */
  readonly delayMs: number;
  /** Told of a delayed build that failed (nothing waits on it to throw to). */
  readonly onError: (error: unknown) => void;
};

export type MadeUpExportBuild = {
  /** Builds the export just asked for in its league: now, or after `delayMs`. */
  readonly build: (leagueId: string, exportId: string) => Promise<void>;
  /** The `exports.build` handler, for a made-up turn that meets the export's job. */
  readonly handler: JobHandler;
};

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function madeUpExportBuild(deps: MadeUpExportBuildDeps): MadeUpExportBuild {
  const buildNow = async (leagueId: string, exportId: string, requestId: string) => {
    const context = { leagueId, accountId: null, requestId };
    await deps.transaction(context, (tx) =>
      buildLeagueExport(tx, exportId.toLowerCase(), deps.now()),
    );
  };
  return {
    build: async (leagueId, exportId) => {
      if (deps.delayMs <= 0) {
        await buildNow(leagueId, exportId, exportId);
        return;
      }
      setTimeout(() => {
        buildNow(leagueId, exportId, exportId).catch(deps.onError);
      }, deps.delayMs);
    },
    handler: async (job: QueuedJob) => {
      const exportId = job.ids['exportId'];
      if (exportId === undefined || !uuidShape.test(exportId)) {
        throw Object.assign(new Error('The exports.build job has no exportId.'), {
          code: 'bad_job_data',
          retryable: false,
        });
      }
      await buildNow(job.leagueId, exportId, job.id);
    },
  };
}
