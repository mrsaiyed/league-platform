// The `exports.build` job (T7 §2, step 2.132, O-9): builds one export of the job's league
// (core's buildLeagueExport) inside that league's fence (T-63). The job holds the export's
// id and nothing else (T-131). Run twice it makes one export (T-137): the second run finds
// it ready and changes nothing. The clock is given, so a test says what time it is. A
// failure is thrown and kept by the queue as a fixed code only (errorCodeOf), never a
// message; an export left `preparing` is the request command's to show as not ready.
import {
  buildLeagueExport,
  type ExportsTx,
  type JobHandler,
  type QueuedJob,
  type TransactionRunner,
} from '@srleagues/core';

export type ExportJobDeps = {
  /** One transaction for the job's league with no account set; commits when its work returns. */
  readonly transaction: TransactionRunner<ExportsTx>;
  /** The time now, as the worker's clock says it. */
  readonly now: () => Date;
  /**
   * Told once when the job's export is not in its league (S-144): an id that never was an
   * export, or another league's. The job is still done (trying again cannot find it).
   */
  readonly onNotFound?: (jobId: string) => void;
};

/** A job whose ids cannot be this job's: trying again cannot help. */
export class BadExportJobError extends Error {
  readonly code = 'bad_job_data';
  readonly retryable = false;
  constructor() {
    super('The exports.build job has no exportId.');
    this.name = 'BadExportJobError';
  }
}

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function runExportBuild(deps: ExportJobDeps): JobHandler {
  return async (job: QueuedJob) => {
    const exportId = job.ids['exportId'];
    if (exportId === undefined || !uuidShape.test(exportId)) throw new BadExportJobError();
    // No account: the worker acts for nobody (T-226). The job's id ties its log lines together.
    const context = { leagueId: job.leagueId, accountId: null, requestId: job.id };
    const built = await deps.transaction(context, (tx) =>
      buildLeagueExport(tx, exportId.toLowerCase(), deps.now()),
    );
    if (built === 'not-found') deps.onNotFound?.(job.id);
  };
}
