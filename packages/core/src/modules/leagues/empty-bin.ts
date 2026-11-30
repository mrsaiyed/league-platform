// The nightly emptying of the bin (T-51): removes for good what has been in it for 30
// days, in one league. The worker runs it once per league, inside that league's fence
// (T-63), with the clock it was given, so a test can say what time it is. It acts for
// nobody (T-226), so it is a function the worker calls in its transaction, not a
// command. Running it twice does no harm (T-137): the second run finds nothing left.
import type { CommandContext, Job } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import { binCutoff, type BinCounts, type BinTx } from './bin.ts';

/** The job type that does it (T7 §2). Its ids are empty: the league is the job's league. */
export const binEmptyJob = 'bin.empty';

/**
 * The one `bin.empty` job of a league for the night `now` falls in (step 2.91, T-568):
 * its dedupe key is that night's date in UTC, so the timer firing twice, a restart or a
 * second worker queues it once (T7 §1). It holds no ids: the league is the job's own.
 */
export function nightlyBinEmptyJob(leagueId: string, now: Date): Job {
  return { type: binEmptyJob, leagueId, ids: {}, dedupeKey: now.toISOString().slice(0, 10) };
}

export async function emptyBin(tx: BinTx, context: CommandContext, now: Date): Promise<BinCounts> {
  const counts = await tx.bin.purge(binCutoff(now));
  const total =
    counts.adjustments +
    counts.games +
    counts.courts +
    counts.venues +
    counts.teams +
    counts.divisions +
    counts.people;
  if (total > 0) {
    await recordActivity(tx, context, { action: 'leagues.empty_bin', details: { ...counts } });
  }
  return counts;
}
