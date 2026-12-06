// When a corrected play happened (step 2.325, T-993): a box score correction moves a foul
// or a turnover from one player to another as a take-back of the first (`unfoul`,
// `unturnover`) and a new play for the second. The engine stamps a play with the period
// and clock it is recorded at, so the moved foul would land in the period the game ended
// in and count toward that period's team fouls and bonus. Each new play here takes the
// time of the play it corrects instead: the one its take-back took away, of the same
// kind and side, in the order they were taken back. A play that corrects none (a foul
// only added) keeps the engine's stamp, as a tap would.
//
// The period the admin gives (step 2.341, T-1066, S-392): when the save names one, every
// new basket, foul and turnover of it lands in that period instead. A corrected play whose
// own time is in that period keeps it; any other play is put at the end of that period
// (clock 0:00, the running time the next period started at), and in the period the game
// stands in it keeps the engine's stamp. Take-backs and a basket moved to a teammate are
// not stamped: the engine keeps a moved basket where it was made.
import type { basketball } from '@srleagues/sports';

/** The engine's stamp of a play, as the corrected play had it. */
export type PlayTime = {
  readonly period: number;
  readonly clockMs: number;
  readonly elapsedMs: number;
};

/** The key of a correction's event payload that keeps the time it was put at (T-1066). */
export const playTimeKey = 'playTime';

type Kind = 'foul' | 'turnover';
type Plays = basketball.GameState['plays'];

/**
 * The end of `period` as the game's plays have it: clock 0:00, at the running time the
 * next period started (its period play). Undefined for the period the game stands in, or
 * one it never left, where the engine's own stamp is right.
 */
export function endOfPeriod(before: Plays, period: number): PlayTime | undefined {
  const next = before.find((p) => p.type === 'period' && p.period > period);
  return next === undefined ? undefined : { period, clockMs: 0, elapsedMs: next.elapsedMs };
}
type Moved = {
  readonly type: string;
  readonly side: basketball.Side;
  readonly playerId: string;
};

const kindOf = (type: string): { kind: Kind; takeBack: boolean } | undefined => {
  if (type === 'foul' || type === 'turnover') return { kind: type, takeBack: false };
  if (type === 'unfoul') return { kind: 'foul', takeBack: true };
  if (type === 'unturnover') return { kind: 'turnover', takeBack: true };
  return undefined;
};

/**
 * For each of `plays`, in order, the time it takes from the play it corrects, or
 * undefined. `before` is the game's plays as saved, the take-backs judged on them as the
 * engine judges them: a player's latest standing foul (or turnover) is the one taken back.
 */
export function correctedPlayTimes(
  before: Plays,
  plays: readonly Moved[],
  period?: number,
): (PlayTime | undefined)[] {
  const standing = new Map<string, PlayTime[]>();
  const keyOf = (kind: Kind, side: string, playerId: string): string =>
    `${kind}|${side}|${playerId.toLowerCase()}`;
  for (const play of before) {
    if (!('playerId' in play) || !('side' in play)) continue;
    const kind = kindOf(play.type);
    if (kind === undefined) continue;
    const list = standing.get(keyOf(kind.kind, play.side, play.playerId)) ?? [];
    if (kind.takeBack) list.pop();
    else list.push({ period: play.period, clockMs: play.clockMs, elapsedMs: play.elapsedMs });
    standing.set(keyOf(kind.kind, play.side, play.playerId), list);
  }
  const takenBack = new Map<string, PlayTime[]>();
  const given = (own: PlayTime | undefined): PlayTime | undefined =>
    period === undefined || own?.period === period ? own : endOfPeriod(before, period);
  return plays.map((play) => {
    const kind = kindOf(play.type);
    if (kind === undefined) return play.type === 'score' ? given(undefined) : undefined;
    const queue = `${kind.kind}|${play.side}`;
    if (kind.takeBack) {
      const time = standing.get(keyOf(kind.kind, play.side, play.playerId))?.pop();
      if (time !== undefined) takenBack.set(queue, [...(takenBack.get(queue) ?? []), time]);
      return undefined;
    }
    return given(takenBack.get(queue)?.shift());
  });
}
