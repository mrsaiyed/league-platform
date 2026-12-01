// The handler for each job type the worker carries out (T7 §2). `email.send` has one kind
// today, the invitation email (ids `{ invitationId }`); other emails come with their own ids
// and are told apart here. `imports.run` reads an uploaded fixtures file (ids `{ importId }`)
// and is offered when the worker is given an imports transaction. `bin.empty` removes what has
// been in a league's bin for 30 days and is offered when the worker is given the bin's transaction.
// `cache.clear` clears a decided or reopened game's season pages from the cache in front of the
// site (ids `{ seasonId, gameId }`, step 2.26) and is always offered. `exports.build` builds
// a league's export (ids `{ exportId }`, step 2.132) and is offered when the worker is given
// the exports' transaction. `schedule.generate` generates a season's schedule into its draft (ids
// `{ seasonId, generationId }`, step 2.74) and is offered when the worker is given the scheduling
// transaction. Every handler but `bin.empty` first asks whether the job's league
// has been deleted by its owner; for such a league it says one line and the job is done
// (step 2.133, T-626); the league's rows keep their unfinished state and restoring it queues
// that work again (core's workRedoneOnRestore). The check is put on by a loop over the whole
// map, never entry by entry, so a new kind has it without being named (T-627); `bin.empty`,
// the one named exception, runs the purge that erases a deleted league after 30 days.
import {
  binEmptyJob,
  exportsBuildJob,
  importsRunJob,
  invitationEmailJob,
  pageCacheClearJob,
  scheduleGenerateJob,
  type BinTx,
  type ExportsTx,
  type ImportsTx,
  type JobHandler,
  type JobHandlers,
  type QueuedJob,
  type TransactionRunner,
} from '@srleagues/core';
import type { PageCache } from '@srleagues/providers';
import { runBinEmptying } from './bin-job.ts';
import { runCacheClear } from './cache-clear-job.ts';
import { runExportBuild, type ExportJobDeps } from './export-job.ts';
import { runImport } from './import-job.ts';
import {
  runScheduleGenerationJob,
  type ScheduleGenerationJobDeps,
} from './schedule-generation-job.ts';
import { sendInvitationEmail, type InvitationEmailDeps } from './invitation-email-job.ts';

/** Whether a job's league has been deleted, and the one line said for its job (T-626). */
export type DeletedLeagueCheck = {
  readonly isDeleted: (leagueId: string) => Promise<boolean>;
  readonly onSkipped: (job: QueuedJob) => void;
};

export type JobHandlerDeps = InvitationEmailDeps & {
  readonly deletedLeague: DeletedLeagueCheck;
  /** The cache in front of the site (the local stand-in, nothing, or Cloudflare). */
  readonly pageCache: PageCache;
  readonly importsTransaction?: TransactionRunner<ImportsTx>;
  /**
   * Offered with the clock it runs by: the nightly emptying of the bin (step 2.76), then the
   * expiry of the league's exports past their 24 hours (step 2.91, T-587).
   */
  readonly bin?: {
    readonly transaction: TransactionRunner<BinTx>;
    readonly exportsTransaction: TransactionRunner<ExportsTx>;
    readonly now: () => Date;
  };
  /** Offered with the clock it runs by: building a league's export (step 2.132). */
  readonly exports?: ExportJobDeps;
  /** Offered with the ids it gives new rounds and games: generating a schedule (step 2.74). */
  readonly scheduling?: ScheduleGenerationJobDeps;
};

/** The handler, except that a deleted league's job does nothing: one line, then done. */
function unlessLeagueDeleted(handler: JobHandler, check: DeletedLeagueCheck): JobHandler {
  return async (job) => {
    if (await check.isDeleted(job.leagueId)) {
      check.onSkipped(job);
      return;
    }
    await handler(job);
  };
}

/** The one kind the deleted-league check is not put on: it carries the purge (T-618, T-627). */
export const runsForDeletedLeague: ReadonlySet<string> = new Set([binEmptyJob]);

export function jobHandlers(deps: JobHandlerDeps): JobHandlers {
  const handlers: Record<string, JobHandler> = {
    [invitationEmailJob]: sendInvitationEmail(deps),
    [pageCacheClearJob]: runCacheClear({ pageCache: deps.pageCache }),
    ...(deps.importsTransaction === undefined
      ? {}
      : { [importsRunJob]: runImport({ transaction: deps.importsTransaction }) }),
    ...(deps.bin === undefined ? {} : { [binEmptyJob]: runBinEmptying(deps.bin) }),
    ...(deps.exports === undefined ? {} : { [exportsBuildJob]: runExportBuild(deps.exports) }),
    ...(deps.scheduling === undefined
      ? {}
      : { [scheduleGenerateJob]: runScheduleGenerationJob(deps.scheduling) }),
  };
  return Object.fromEntries(
    Object.entries(handlers).map(([type, handler]) => [
      type,
      runsForDeletedLeague.has(type) ? handler : unlessLeagueDeleted(handler, deps.deletedLeague),
    ]),
  );
}
