import type { RecentPlay } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { PlayPeriodView } from './build-game.ts';
import { gameWords } from './build-game.ts';
import {
  followLivePlays,
  livePlays,
  type FollowedPlays,
  type LivePlaysInput,
} from './live-plays.ts';
import { finalWatchMsOf } from './live-game-view.tsx';

const play = (playId: string, extra: Partial<RecentPlay> = {}): RecentPlay => ({
  type: 'score',
  side: 'home',
  playerName: null,
  jersey: null,
  points: 2,
  playId,
  period: 1,
  clockMs: 300_000,
  ...extra,
});

const row = (key: string, text = `drawn ${key}`) => ({ key, clock: '9:00', text });
// As the server drew it, newest first.
const drawn: PlayPeriodView[] = [
  { key: '0-1', title: 'Q1', rows: [row('c'), row('b'), row('sub-1', 'Hawks: Ada in'), row('a')] },
];

const input = (recent: RecentPlay[], over: Partial<LivePlaysInput> = {}): LivePlaysInput => ({
  drawn,
  recent,
  words: gameWords(),
  periods: 4,
  teams: { home: 'Hawks', away: 'Bears' },
  colors: { home: '#112233', away: null },
  score: { home: 6, away: 0 },
  scoreWords: { text: '{awayScore}–{homeScore}', spoken: '{away} {awayScore}, {home} {homeScore}' },
  ...over,
});

const keys = (periods: readonly PlayPeriodView[]) =>
  periods.flatMap((p) => p.rows.map((r) => r.key));

describe("a live game's play-by-play on the device (step 2.104, T-755)", () => {
  it('adds a new play on top and keeps the rows older than the recent plays as drawn', () => {
    const shown = livePlays(
      input([play('b'), play('c'), play('d')], { score: { home: 6, away: 0 } }),
    );
    expect(keys(shown)).toEqual(['d', 'c', 'b', 'sub-1', 'a']);
    const top = shown[0]?.rows[0];
    expect(top?.text).toBe('Hawks scored 2');
    // The score after each basket, counted back from the score now.
    expect(shown[0]?.rows.slice(0, 3).map((r) => r.score?.text)).toEqual(['0–6', '0–4', '0–2']);
    expect(shown[0]?.rows[3]?.text).toBe('Hawks: Ada in');
  });

  it('drops a play taken back by Undo and redraws a corrected one', () => {
    expect(keys(livePlays(input([play('a'), play('b')])))).toEqual(['b', 'a']);
    const corrected = livePlays(
      input([play('a'), play('b'), play('c'), play('x', { type: 'unscore', points: 2 })]),
    );
    expect(keys(corrected)).toEqual(['x', 'c', 'b', 'a']);
    expect(corrected[0]?.rows[0]?.text).not.toContain('drawn');
  });

  it('every play taken back: no rows; a new period gets its own table', () => {
    expect(livePlays(input([]))).toEqual([]);
    const shown = livePlays(input([play('c'), play('e', { period: 2 })]));
    expect(shown.map((p) => p.title)).toEqual(['Q2', 'Q1']);
    expect(keys(shown)).toEqual(['e', 'c', 'b', 'sub-1', 'a']);
  });

  it('keeps every older row however many plays come, one message after another', () => {
    const { drawn: arrived, ...feedOf } = input([]);
    const ids = Array.from({ length: 45 }, (_unused, n) => `p${n}`);
    let last: FollowedPlays | null = null;
    for (let n = 1; n <= ids.length; n += 1) {
      // Each message carries the latest 30 plays after c, oldest first.
      const recent = ['c', ...ids.slice(0, n)].slice(-30).map((id) => play(id));
      last = followLivePlays(last, arrived, { ...feedOf, recent });
    }
    expect(keys(last?.shown ?? [])).toEqual([...[...ids].reverse(), 'c', 'b', 'sub-1', 'a']);
    // The same message again: the same list, not drawn afresh.
    expect(followLivePlays(last, arrived, last?.feed ?? feedOf)).toBe(last);
    // The page read again: drawn from what it arrived with.
    const read: PlayPeriodView[] = [{ key: 'again', title: 'Q1', rows: [row('z')] }];
    const again = followLivePlays(last, read, { ...feedOf, recent: [play('z')] });
    expect(keys(again.shown)).toEqual(['z']);
  });

  it('a message missed with more plays than one carries: the older rows wait for a reading again', () => {
    expect(keys(livePlays(input([play('y'), play('z')])))).toEqual(['z', 'y']);
  });

  it("an 'other' play keeps the server's row, or is drawn as a plain row (T-762)", () => {
    const shown = livePlays(
      input([play('a'), play('sub-1', { type: 'other' }), play('q', { type: 'other' })]),
    );
    expect(keys(shown)).toEqual(['q', 'sub-1', 'a']);
    expect(shown[0]?.rows[0]?.text).toBe('The clock or the game changed');
    expect(shown[0]?.rows[0]?.score).toBeUndefined();
  });

  it('a foul, a turnover and a timeout taken back each get their own row (T-763)', () => {
    const back = { playerName: null, jersey: null } as const;
    const shown = livePlays(
      input([
        play('a'),
        play('f', { ...back, type: 'unfoul' }),
        play('t', { ...back, type: 'unturnover', side: 'away' }),
        play('o', { ...back, type: 'untimeout' }),
      ]),
    );
    expect(shown[0]?.rows.slice(0, 3).map((r) => r.text)).toEqual([
      'Timeout taken back (Hawks)',
      'Turnover taken back (Bears)',
      'Foul taken back (Hawks)',
    ]);
  });
});

describe('how long a page checks a game it saw final (S-36, S-197)', () => {
  it("the league's reopen minutes, never less than 10", () => {
    expect(finalWatchMsOf(30)).toBe(1_800_000);
    expect(finalWatchMsOf(0)).toBe(600_000);
    expect(finalWatchMsOf(undefined)).toBe(600_000);
    expect(finalWatchMsOf(1440)).toBe(86_400_000);
  });
});
