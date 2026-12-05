// When a corrected play happened (step 2.325, T-993): a box score correction moves a foul
// or a turnover from one player to another as a take-back of the first (`unfoul`,
// `unturnover`) and a new play for the second. The engine stamps a play with the period
// and clock it is recorded at, so the moved foul would land in the period the game ended
// in and count toward that period's team fouls and bonus. Each new play here takes the
// time of the play it corrects instead: the one its take-back took away, of the same
// kind and side, in the order they were taken back. A play that corrects none (a foul
// only added) keeps the engine's stamp, as a tap would.
import type { basketball } from '@srleagues/sports';

/** The engine's stamp of a play, as the corrected play had it. */
export type PlayTime = {
  readonly period: number;
  readonly clockMs: number;
  readonly elapsedMs: number;
};

type Kind = 'foul' | 'turnover';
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
  before: basketball.GameState['plays'],
  plays: readonly Moved[],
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
  return plays.map((play) => {
    const kind = kindOf(play.type);
    if (kind === undefined) return undefined;
    const queue = `${kind.kind}|${play.side}`;
    if (kind.takeBack) {
      const time = standing.get(keyOf(kind.kind, play.side, play.playerId))?.pop();
      if (time !== undefined) takenBack.set(queue, [...(takenBack.get(queue) ?? []), time]);
      return undefined;
    }
    return takenBack.get(queue)?.shift();
  });
}
