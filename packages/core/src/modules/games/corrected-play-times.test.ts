// When a corrected play happened (step 2.325, T-993): each moved play takes the time of
// the play its take-back took away; an added play takes none.
import { basketball } from '@srleagues/sports';
import { describe, expect, it } from 'vitest';
import { correctedPlayTimes } from './corrected-play-times.ts';

const at = (state: basketball.GameState, command: basketball.Command, now: number) =>
  basketball.apply(state, command, { id: `p-${now}`, now });

describe('correctedPlayTimes', () => {
  it('a moved foul takes the time of the latest standing foul of the player taken back', () => {
    let s = basketball.newGame(basketball.QUARTERS, 0);
    s = at(s, { type: 'foul', side: 'home', playerId: 'H1' }, 1000);
    s = at(s, { type: 'period', period: 2 }, 2000);
    s = at(s, { type: 'foul', side: 'home', playerId: 'h2' }, 3000);
    const [first] = s.plays.filter((p) => p.type === 'foul');
    const times = correctedPlayTimes(s.plays, [
      { type: 'unfoul', side: 'home', playerId: 'h1' },
      { type: 'foul', side: 'away', playerId: 'a1' },
      { type: 'foul', side: 'home', playerId: 'h3' },
      { type: 'foul', side: 'home', playerId: 'h4' },
      { type: 'score', side: 'home', playerId: 'h3' },
    ]);
    expect(times).toEqual([
      undefined,
      undefined,
      { period: 1, clockMs: first?.clockMs, elapsedMs: first?.elapsedMs },
      undefined,
      undefined,
    ]);
  });
});
