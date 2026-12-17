// THE WORKER'S SCHEDULE GENERATION, DONE BY THE WEB APP ITSELF, ON THE MADE-UP DATABASE ONLY
// (step 2.360, as made-up-import-read.ts does for imports, record 086). NEVER ON A REAL
// DATABASE: there the worker runs `schedule.generate` (apps/worker/src/jobs/
// schedule-generation-job.ts).
//
// The made-up database lives in the web app's own memory, where no worker can reach it, so
// right after "Generate" is pressed the app generates that request, and only that one, as the
// worker's job does: core's runScheduleGeneration in a transaction for the league with no
// account (T-226), travel weighed with the straight-line estimator. Run twice it does nothing
// (T-137): the job, still in the jobs table, is the made-up invitation turn's to settle
// (`handler`), and it finds the request done.
import {
  runScheduleGeneration,
  type JobHandler,
  type QueuedJob,
  type SchedulingTx,
  type TransactionRunner,
} from '@srleagues/core';
import { randomUUID } from 'node:crypto';
import { travelEstimator } from './place-services.ts';

export type MadeUpGeneration = {
  /** Generates the request just made in its league, before the page answers. */
  readonly generate: (leagueId: string, seasonId: string, generationId: string) => Promise<void>;
  /** The `schedule.generate` handler, for a made-up turn that meets the request's job. */
  readonly handler: JobHandler;
};

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function madeUpGeneration(deps: {
  readonly transaction: TransactionRunner<SchedulingTx>;
}): MadeUpGeneration {
  const run = async (
    leagueId: string,
    seasonId: string,
    generationId: string,
    requestId: string,
  ) => {
    if (!uuidShape.test(seasonId) || !uuidShape.test(generationId)) return;
    const context = { leagueId, accountId: null, requestId };
    const ids = { seasonId: seasonId.toLowerCase(), generationId: generationId.toLowerCase() };
    await deps.transaction(context, (tx) =>
      runScheduleGeneration(tx, ids, randomUUID, travelEstimator),
    );
  };
  return {
    generate: (leagueId, seasonId, generationId) =>
      run(leagueId, seasonId, generationId, generationId),
    handler: async (job: QueuedJob) => {
      await run(job.leagueId, job.ids['seasonId'] ?? '', job.ids['generationId'] ?? '', job.id);
    },
  };
}
