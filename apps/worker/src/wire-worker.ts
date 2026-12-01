// The worker's wiring (T2 §2: job startup and dispatch, no rules). Given settings,
// it opens the database handle and picks the queue and the email sender for the
// environment (record 012, T-140):
//
//   local, test     the table queue (jobs run straight from the jobs table), and
//                   captured email
//   staging         the pg-boss queue, as in production, and captured email, each one
//                   to a made-up address kept in the database's kept emails, in place
//                   of files on the host (step 2.204, record 098: keptEmailSender;
//                   EMAIL_CAPTURE_DIR is not used there)
//   production      the pg-boss queue, and Resend
//
// It also makes the job handlers (jobs/job-handlers.ts), each job's transaction
// bound to the database's stores; the caller passes them to `queue.start`. Queue
// faults and what became of each job go to the logger (worker-log.ts).
//
// Opening is all it does: nothing connects yet. Reading the settings, checking the
// login role and starting the queue are start-worker.ts's.
import { randomUUID } from 'node:crypto';
import {
  errorCodeOf,
  nightlyBinEmptyJob,
  type BinTx,
  type EmailSender,
  type ExportsTx,
  type ImportsTx,
  type SchedulingTx,
  type JobHandlers,
  type WorkQueue,
} from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  binStore,
  commandTransaction,
  createDatabase,
  createPgBoss,
  exportsStore,
  importsStore,
  jobsStore,
  keepEmail,
  keepFailureOf,
  leagueIsDeleted,
  emailDeliveriesStore,
  leaguesStore,
  listLeagueIdsForNightly,
  pgBossQueue,
  schedulingStore,
  tableQueue,
  tidySignInStore,
  withTransaction,
  type DatabaseHandle,
  type DatabaseSource,
  type QueueOptions,
  claimSignInRemovals,
  signInRemovalsWaiting,
  settleSignInRemoval,
} from '@srleagues/database';
import { silentErrorReporter, type ErrorReporter, type Logger } from '@srleagues/observability';
import {
  createLocalPageCache,
  createPageCacheOff,
  emailSenderFor,
  keptEmailSender,
  createSupabaseUserRemover,
} from '@srleagues/providers';
import {
  checkedInvitationEmailSettings,
  type InvitationEmailTx,
} from './jobs/invitation-email-job.ts';
import { jobHandlers } from './jobs/job-handlers.ts';
import type { SignInRemovalWork } from './sign-in-removals.ts';
import type { NightlyWork } from './nightly-timer.ts';
import { jobLogger, queueDatabaseWatch, reportingHandlers } from './worker-log.ts';

export type WorkerSettings = {
  readonly appEnv: 'local' | 'test' | 'staging' | 'production';
  readonly database: DatabaseSource;
  readonly resendApiKey?: string | undefined;
  /** The sign-in service (SUPABASE_URL, SUPABASE_SECRET_KEY), for the removals (T-695). */
  readonly signInService?: { readonly projectUrl: string; readonly secretKey: string } | undefined;
  /** Where captured emails are written, outside production. */
  readonly captureDirectory?: string | undefined;
  /** Our site's origin, such as `https://oursite.com`, for links in emails (T-34). */
  readonly siteOrigin: string;
  /** The address league mail is sent from (T7 §6, T-139). */
  readonly sendingAddress: string;
  readonly queue?: QueueOptions;
  /** Where errors are reported (step 2.209, ERROR_REPORTS). Left out: nowhere. */
  readonly errorReporter?: ErrorReporter;
  /** The clock of the queue's database watch, in ms. Default Date.now. */
  readonly now?: () => number;
};

export type WiredWorker = {
  readonly db: DatabaseHandle;
  readonly queue: WorkQueue;
  readonly email: EmailSender;
  readonly emailKind: 'resend' | 'capture';
  /**
   * The sign-in users erasures queued for removal (T-695): null on staging or production
   * without the sign-in service's settings, when they wait in the database.
   */
  readonly signInRemovals: SignInRemovalWork;
  /** The handler for each job type, for `queue.start`. */
  readonly handlers: JobHandlers;
  /** What the nightly timer does (nightly-timer.ts, step 2.91). */
  readonly nightly: NightlyWork;
  /** Stops the queue, then closes the database. */
  readonly close: () => Promise<void>;
};

export function wireWorker(settings: WorkerSettings, logger: Logger): WiredWorker {
  // First, so a missing production key or a setting the emails cannot use throws
  // before anything is opened or any job runs (record 023).
  const staging = settings.appEnv === 'staging';
  const email = emailSenderFor(staging ? { ...settings, captureDirectory: undefined } : settings);
  checkedInvitationEmailSettings(settings);
  const db = createDatabase(settings.database);
  // On the test copy each email to a made-up address is kept in its database, for
  // scripts/read-kept-emails.mjs; one not kept is told by its kind only (T4 §10).
  const sender: EmailSender =
    staging && email.kind === 'capture'
      ? keptEmailSender({
          appEnv: settings.appEnv,
          sender: email.sender,
          keep: (kept) => keepEmail(db, kept),
          failureOf: keepFailureOf,
          onNotKept: (kind) => logger.warn('worker.email_not_kept', { kind }),
        })
      : email.sender;
  // Step 2.209: a lost database is told once and its return once (queueDatabaseWatch); a
  // job that throws or fails for good goes to the error reporter as well as the log.
  const reporter = settings.errorReporter ?? silentErrorReporter();
  const watch = queueDatabaseWatch({ logger, reporter, now: settings.now ?? Date.now });
  const given = settings.queue;
  const options: QueueOptions = {
    log: jobLogger(logger, reporter),
    ...given,
    onError: (error) => {
      watch.onError(error);
      given?.onError?.(error);
    },
    onPolled: () => {
      watch.onPolled();
      given?.onPolled?.();
    },
  };
  const queue =
    settings.appEnv === 'local' || settings.appEnv === 'test'
      ? tableQueue(db, options)
      : pgBossQueue(db, createPgBoss(settings.database), options);
  // Each job's transaction: one league, the stores its handler needs (T-28).
  const transaction = commandTransaction<InvitationEmailTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    leagues: leaguesStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
    emailDeliveries: emailDeliveriesStore(scope),
  }));
  const importsTransaction = commandTransaction<ImportsTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    imports: importsStore(scope),
    scheduling: schedulingStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  const binTransaction = commandTransaction<BinTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    bin: binStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  const schedulingTransaction = commandTransaction<SchedulingTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    scheduling: schedulingStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  const exportsTransaction = commandTransaction<ExportsTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    exports: exportsStore(scope),
  }));
  // The cache in front of the site (step 2.26, T-309): locally the stand-in, which records
  // what it clears; elsewhere nothing yet, as no answer a shared cache keeps carries a label
  // beyond the snapshot's 2 seconds. Cloudflare's adapter is given its zone and key when the
  // site's pages are cached (record 106).
  const pageCache =
    settings.appEnv === 'local' || settings.appEnv === 'test'
      ? createLocalPageCache()
      : createPageCacheOff();
  // Both wraps apply to every handler: the reporting wrap (step 2.209) outside, the
  // deleted-league check (T-626, T-627) inside jobHandlers, so a skipped job reports nothing.
  const handlers = reportingHandlers(
    jobHandlers({
      // T-626: a job of a league its owner deleted does nothing, by its id and type only.
      deletedLeague: {
        isDeleted: (leagueId) =>
          withTransaction(db, { leagueId }, (scope) => leagueIsDeleted(scope)),
        onSkipped: (job) => logger.info('worker.league_deleted', { jobId: job.id, type: job.type }),
      },
      pageCache,
      bin: {
        transaction: binTransaction,
        exportsTransaction: exportsTransaction,
        now: () => new Date(),
      },
      exports: {
        transaction: exportsTransaction,
        now: () => new Date(),
        // S-144: one line for a job whose export is not in its league, by the job's id only.
        onNotFound: (jobId) => logger.warn('worker.export_not_found', { jobId }),
      },
      importsTransaction,
      // Step 2.74: generating a schedule; each new round and game gets a fresh id.
      scheduling: { transaction: schedulingTransaction, newId: () => randomUUID() },
      transaction,
      email: sender,
      siteOrigin: settings.siteOrigin,
      sendingAddress: settings.sendingAddress,
    }),
    reporter,
  );
  // The nightly timer's work (step 2.91, T-568): the leagues are read with no league and
  // no account set; each league's job is queued in that league's own transaction.
  const jobsTransaction = commandTransaction<Pick<BinTx, 'jobs'>>(db, (scope) => ({
    jobs: jobsStore(scope),
  }));
  const nightly: NightlyWork = {
    listLeagueIds: () => withTransaction(db, {}, (scope) => listLeagueIdsForNightly(scope)),
    queueBinEmpty: (leagueId, now) =>
      jobsTransaction({ leagueId, accountId: null, requestId: 'nightly' }, (tx) =>
        tx.jobs.enqueue(nightlyBinEmptyJob(leagueId, now)),
      ),
    // By the database's own clock, not the timer's (2.91 review L5).
    tidySessions: async () => {
      await tidySignInStore(db);
    },
  };
  // Locally and in tests the sign-in store is our database, which the erasure already
  // emptied: nothing is left at a service, so each removal is already gone.
  const remove =
    settings.signInService !== undefined
      ? createSupabaseUserRemover({
          ...settings.signInService,
          fetch: (url, init) => fetch(url, init),
        })
      : settings.appEnv === 'local' || settings.appEnv === 'test'
        ? async () => 'already-gone' as const
        : null;
  // Without the sign-in settings, nothing is claimed and each round logs the rows
  // waiting (T-702): the settings stay optional, so a missing one never stops a start.
  const signInRemovals: SignInRemovalWork = {
    claim: () => claimSignInRemovals(db, 20, 300),
    remove,
    settle: (removalId, removed, code) => settleSignInRemoval(db, removalId, removed, code),
    waiting: () => signInRemovalsWaiting(db),
  };
  return {
    db,
    queue,
    email: sender,
    emailKind: email.kind,
    signInRemovals,
    handlers,
    nightly,
    close: async () => {
      await queue.stop();
      await db.close();
    },
  };
}
