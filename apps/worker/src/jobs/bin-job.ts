// The `bin.empty` job (T7 §2, step 2.76): removes for good what has been in one league's
// bin for 30 days (T-51), and first, a whole league its owner deleted over 30 days ago
// (O-10, step 2.133). Below, as it was:
// bin for 30 days (T-51). The nightly timer (step 2.91) queues one per league each night.
// The same night's job then marks the league's ready exports past their 24 hours expired,
// which empties their files (T-558, T-587), through the export store's own expiry, in a
// second transaction of the same league, so a league that never exports again does not
// keep its last file. Each job runs inside its own league's
// fence (T-63); it holds no ids, the league is the job's own. The
// clock is given, so a test says what time it is. Run twice it does no harm (T-137): the
// second run finds nothing left. A failure is thrown and kept by the queue as a fixed
// code only (errorCodeOf), never a message.
import {
  emptyBin,
  expirePastExports,
  purgeDeletedLeague,
  type BinTx,
  type ExportsTx,
  type JobHandler,
  type QueuedJob,
  type TransactionRunner,
} from '@srleagues/core';

export type BinJobDeps = {
  /** One transaction for the job's league with no account set; commits when its work returns. */
  readonly transaction: TransactionRunner<BinTx>;
  /** The same league's exports, for the expiry that follows (T-587). */
  readonly exportsTransaction: TransactionRunner<ExportsTx>;
  /** The time now, as the worker's clock says it. */
  readonly now: () => Date;
};

export function runBinEmptying(deps: BinJobDeps): JobHandler {
  return async (job: QueuedJob) => {
    // No account: the worker acts for nobody (T-226). The job's id ties its log lines together.
    const context = { leagueId: job.leagueId, accountId: null, requestId: job.id };
    const now = deps.now();
    // A bin that fails to empty (its transaction rolled back) does not stop the exports'
    // expiry, a transaction of its own (2.91 review L1); the failure is then thrown, so
    // the queue logs it by its code (worker.job) and tries the job again.
    // A league its owner deleted over 30 days ago is erased first, whole (O-10, step
    // 2.133): its bin and its exports go with it, so nothing is left to empty. The erasure
    // is a transaction of its own (fix round 2): one that fails rolls back alone, the bin
    // is emptied and the exports expire as on any night, and then its failure is thrown,
    // so the queue logs one line for this league and every other league's job runs as
    // ever.
    let failure: { readonly error: unknown } | undefined;
    try {
      if (await deps.transaction(context, (tx) => purgeDeletedLeague(tx, now))) return;
    } catch (error) {
      failure = { error };
    }
    try {
      await deps.transaction(context, (tx) => emptyBin(tx, context, now));
    } catch (error) {
      failure ??= { error };
    }
    try {
      await deps.exportsTransaction(context, (tx) => expirePastExports(tx, now));
    } catch (error) {
      failure ??= { error };
    }
    // The first failure is the one the queue logs.
    if (failure !== undefined) throw failure.error;
  };
}
