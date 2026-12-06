// The order of a game's play-by-play (step 2.341 fix, T-1067): by period, then by running
// time, plays at the same time in the order they were saved. The engine saves a play at
// the end of its list, so a play a box score correction puts in an earlier period (its own
// period, T-993, or the one the admin gives, T-1066) would otherwise be read as the newest
// of the game: a second table of that period above the last, and the running score beside
// it the final one. A tracked game's own plays are already in this order. A list that is
// not all engine plays (a period and a running time on each) is kept as it is saved.

const timeOf = (play: unknown): { period: number; elapsedMs: number } | undefined => {
  if (typeof play !== 'object' || play === null) return undefined;
  const { period, elapsedMs } = play as { period?: unknown; elapsedMs?: unknown };
  return typeof period === 'number' && typeof elapsedMs === 'number'
    ? { period, elapsedMs }
    : undefined;
};

export function inPlayOrder<T>(plays: readonly T[]): readonly T[] {
  const timed = plays.map((play, index) => ({ play, index, time: timeOf(play) }));
  const all = timed.flatMap((p) => (p.time === undefined ? [] : [{ ...p, time: p.time }]));
  if (all.length !== plays.length) return plays;
  return all
    .sort(
      (a, b) =>
        a.time.period - b.time.period || a.time.elapsedMs - b.time.elapsedMs || a.index - b.index,
    )
    .map((p) => p.play);
}
