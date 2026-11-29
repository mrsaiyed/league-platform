// T-558 and T-563: marks the league's ready exports past their 24 hours expired, which
// empties their files; the rows stay. Run whenever any export of the league is asked for,
// listed or downloaded, and by every build, so an old file never waits for the league's next
// build to go (the nightly timer of step 2.91 will also do it). One saved by another run
// meanwhile is left as it is.
import type { ExportsStore } from './ports.ts';

export async function expirePastExports(
  tx: { readonly exports: Pick<ExportsStore, 'listExpired' | 'save'> },
  now: Date,
): Promise<void> {
  for (const old of await tx.exports.listExpired(now)) {
    await tx.exports.save(old.id, { status: 'expired' }, old.version);
  }
}
