// The erasing of a league its owner deleted (O-10, step 2.133 part 1), once its 30 days
// are over: the nightly bin.empty job runs it first, inside the league's fence (T-63),
// with the clock it was given, so a test can say what time it is. It acts for nobody
// (T-226) and writes no league activity: there is no league left to hold it; the
// platform's own log keeps the entry (0039). Running it twice does no harm (T-137): the
// second run finds no league.
import { binCutoff, type BinTx } from './bin.ts';

export async function purgeDeletedLeague(tx: BinTx, now: Date): Promise<boolean> {
  return tx.bin.purgeDeletedLeague(binCutoff(now));
}
