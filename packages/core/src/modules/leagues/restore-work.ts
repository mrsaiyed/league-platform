// What restoring a deleted league queues again (step 2.133, T-626 as rewritten). While a
// league is deleted, every job of it but `bin.empty` does nothing (the worker's wrap,
// T-627), and the league's own rows keep their unfinished state: an invitation pending
// and unsent, an export preparing, an import still being read, a schedule generation
// request still waiting in its season's draft (step 2.74). Restoring the league
// queues that work again, kind by kind. Every kind the worker carries out has its entry
// here, either the jobs it queues again or the one line that says there is nothing to
// redo; the worker's test fails when a kind it carries out has none (T-627).
import type { Job, JobType } from '../../command/index.ts';

/** The league's unfinished work, read under the restore's lock before the mark is cleared. */
export type UnfinishedWork = {
  /** Pending invitations whose email was not sent before the league was deleted (T-628). */
  readonly invitationIds: readonly string[];
  /** Exports still preparing. */
  readonly exportIds: readonly string[];
  /** Imports whose file is still being read. */
  readonly importIds: readonly string[];
  /** Schedule generation requests still waiting in a season's draft (step 2.74). */
  readonly generations: readonly { readonly seasonId: string; readonly generationId: string }[];
};

export type RestoreWork =
  | { readonly jobs: (work: UnfinishedWork, leagueId: string) => readonly Job[] }
  | { readonly nothingToRedo: string };

/** By job kind: what restoring a league queues again, or why nothing. */
export const workRedoneOnRestore: Readonly<Partial<Record<JobType, RestoreWork>>> = {
  'email.send': {
    jobs: (work, leagueId) =>
      work.invitationIds.map((invitationId) => ({
        type: 'email.send',
        leagueId,
        ids: { invitationId },
      })),
  },
  'exports.build': {
    jobs: (work, leagueId) =>
      work.exportIds.map((exportId) => ({ type: 'exports.build', leagueId, ids: { exportId } })),
  },
  'imports.run': {
    jobs: (work, leagueId) =>
      work.importIds.map((importId) => ({ type: 'imports.run', leagueId, ids: { importId } })),
  },
  // A clear skipped while it was deleted is lost, and the cache may hold its pages as not
  // found: one league-wide clear (no ids) covers both.
  'cache.clear': { jobs: (_work, leagueId) => [{ type: 'cache.clear', leagueId, ids: {} }] },
  // A generation request left waiting is generated as asked (step 2.74 fix 2): the job works
  // only on a request still waiting, so a second run changes nothing (T-137).
  'schedule.generate': {
    jobs: (work, leagueId) =>
      work.generations.map((ids) => ({ type: 'schedule.generate', leagueId, ids: { ...ids } })),
  },
  'bin.empty': {
    nothingToRedo: 'bin.empty: nothing to redo, it ran every night while the league was deleted',
  },
};

/** What restoring queued again: how many jobs of each kind, and the kinds with nothing to redo. */
export type RequeuedWork = {
  readonly queued: readonly { readonly type: JobType; readonly count: number }[];
  readonly nothingToRedo: readonly string[];
};

/** The jobs to queue again for `work`, and what to say of each kind. */
export function restoreJobs(
  work: UnfinishedWork,
  leagueId: string,
): {
  readonly jobs: readonly Job[];
  readonly said: RequeuedWork;
} {
  const jobs: Job[] = [];
  const queued: { type: JobType; count: number }[] = [];
  const nothingToRedo: string[] = [];
  for (const [type, entry] of Object.entries(workRedoneOnRestore) as [JobType, RestoreWork][]) {
    if ('nothingToRedo' in entry) {
      nothingToRedo.push(entry.nothingToRedo);
      continue;
    }
    const these = entry.jobs(work, leagueId);
    jobs.push(...these);
    queued.push({ type, count: these.length });
  }
  return { jobs, said: { queued, nothingToRedo } };
}
