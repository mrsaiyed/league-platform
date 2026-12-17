// The `schedule.generate` job (T2 §1, step 2.74): generates the schedule a waiting request in
// the season's draft asks for and writes it, with its fairness report, into the draft (core's
// runScheduleGeneration). The job holds the season's and the request's ids only (T-131). Run
// twice it does no harm (T-137): core works only on a request still waiting and saves only at
// the draft version it read; a draft saved meanwhile by the admin is a retryable error, and the
// next attempt reads it again.
import {
  runScheduleGeneration,
  type JobHandler,
  type QueuedJob,
  type SchedulingTx,
  type TransactionRunner,
} from '@srleagues/core';
import { createStraightLineEstimator } from '@srleagues/providers';

/** Miles in a straight line (T-1091), worked out here: travel weighed as the request asks. */
const estimator = createStraightLineEstimator();

export type ScheduleGenerationJobDeps = {
  /** One transaction for the job's league with no account set; commits when its work returns. */
  readonly transaction: TransactionRunner<SchedulingTx>;
  /** A new id for each round and game the generator adds. */
  readonly newId: () => string;
};

/** A job whose ids cannot be this job's: trying again cannot help. */
export class BadScheduleGenerationJobError extends Error {
  readonly code = 'bad_job_data';
  readonly retryable = false;
  constructor() {
    super('The schedule.generate job has no seasonId or generationId.');
    this.name = 'BadScheduleGenerationJobError';
  }
}

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function runScheduleGenerationJob(deps: ScheduleGenerationJobDeps): JobHandler {
  return async (job: QueuedJob) => {
    const seasonId = job.ids['seasonId'];
    const generationId = job.ids['generationId'];
    if (
      seasonId === undefined ||
      generationId === undefined ||
      !uuidShape.test(seasonId) ||
      !uuidShape.test(generationId)
    ) {
      throw new BadScheduleGenerationJobError();
    }
    // No account: the worker acts for nobody (T-226). The job's id ties its log lines together.
    const context = { leagueId: job.leagueId, accountId: null, requestId: job.id };
    const ids = { seasonId: seasonId.toLowerCase(), generationId: generationId.toLowerCase() };
    await deps.transaction(context, (tx) => runScheduleGeneration(tx, ids, deps.newId, estimator));
  };
}
