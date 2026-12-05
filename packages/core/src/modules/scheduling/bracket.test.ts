// Step 2.304 part a: a four-team bracket laid out by hand fills itself as games go final, and
// a reopened game empties the slot after it (S-4 custom; made-up teams, T-201).
import { describe, expect, it } from 'vitest';
import {
  bracketProblems,
  bracketWinner,
  fillBracket,
  type BracketGame,
  type BracketSlot,
} from './bracket.ts';

const [A, B, C, D] = ['team-a', 'team-b', 'team-c', 'team-d'];
const seeds = [A, B, C, D];
const slots: BracketSlot[] = [
  {
    id: 'final',
    round: 2,
    position: 1,
    home: { kind: 'winner', slotId: 'semi-1' },
    away: { kind: 'winner', slotId: 'semi-2' },
    gameId: 'g-final',
  },
  {
    id: 'semi-1',
    round: 1,
    position: 1,
    home: { kind: 'seed', seed: 1 },
    away: { kind: 'seed', seed: 4 },
    gameId: 'g-1',
  },
  {
    id: 'semi-2',
    round: 1,
    position: 2,
    home: { kind: 'team', teamId: B },
    away: { kind: 'seed', seed: 3 },
    gameId: 'g-2',
  },
];
const game = (
  id: string,
  home: string,
  away: string,
  status: string,
  score: [number, number] | null = null,
): BracketGame => ({
  id,
  status,
  homeTeamId: home,
  awayTeamId: away,
  homeScore: score?.[0] ?? null,
  awayScore: score?.[1] ?? null,
});

describe('a bracket laid out by hand (step 2.304, S-4 custom)', () => {
  it('waits for its semifinals, then fills the final from their winners', () => {
    const before = [game('g-1', A, D, 'scheduled'), game('g-2', B, C, 'scheduled')];
    expect(fillBracket(slots, before, seeds)).toEqual([
      { slotId: 'semi-1', home: A, away: D, winner: null },
      { slotId: 'semi-2', home: B, away: C, winner: null },
      { slotId: 'final', home: null, away: null, winner: null },
    ]);
    const semis = [game('g-1', A, D, 'final', [40, 42]), game('g-2', B, C, 'forfeit', [20, 0])];
    expect(fillBracket(slots, semis, seeds).at(-1)).toEqual({
      slotId: 'final',
      home: D,
      away: B,
      winner: null,
    });
    const all = [...semis, game('g-final', D, B, 'final', [51, 49])];
    expect(fillBracket(slots, all, seeds).at(-1)?.winner).toBe(D);
  });

  it('empties the slot after a reopened game', () => {
    const reopened = [game('g-1', A, D, 'live', [40, 42]), game('g-2', B, C, 'final', [30, 31])];
    expect(fillBracket(slots, reopened, seeds).at(-1)).toEqual({
      slotId: 'final',
      home: null,
      away: C,
      winner: null,
    });
  });

  it('names no winner for a tie, a game with no score, or a game not of the slot’s teams', () => {
    expect(bracketWinner(game('x', A, B, 'final', [3, 3]))).toBeNull();
    expect(bracketWinner(game('x', A, B, 'final'))).toBeNull();
    const wrong = [game('g-1', A, C, 'final', [9, 1])];
    expect(fillBracket(slots, wrong, seeds)[0]?.winner).toBeNull();
  });

  it('leaves a seed open when the standings have fewer teams', () => {
    expect(fillBracket(slots, [], [A, B])[0]).toEqual({
      slotId: 'semi-1',
      home: A,
      away: null,
      winner: null,
    });
  });

  it('never fills a side from a slot of the same or a later round', () => {
    const sameRound: BracketSlot[] = [
      slots[1]!,
      { ...slots[2]!, away: { kind: 'winner', slotId: 'semi-1' } },
    ];
    const decided = [game('g-1', A, D, 'final', [50, 10])];
    expect(fillBracket(sameRound, decided, seeds)[1]).toEqual({
      slotId: 'semi-2',
      home: B,
      away: null,
      winner: null,
    });
  });

  it('finds a layout that is not sound, each by its slot', () => {
    expect(bracketProblems(slots)).toEqual([]);
    const loop: BracketSlot[] = [
      { ...slots[1]!, home: { kind: 'winner', slotId: 'final' } },
      slots[0]!,
      { ...slots[2]!, position: 1, gameId: 'g-1', away: { kind: 'winner', slotId: 'gone' } },
      {
        id: 'extra',
        round: 3,
        position: 1,
        home: { kind: 'winner', slotId: 'semi-2' },
        away: { kind: 'open' },
        gameId: null,
      },
    ];
    expect(bracketProblems(loop)).toEqual([
      { code: 'slot-not-earlier', slotId: 'semi-1', feeds: 'final' },
      { code: 'place-taken', slotId: 'semi-2' },
      { code: 'game-twice', slotId: 'semi-2' },
      { code: 'slot-unknown', slotId: 'semi-2', feeds: 'gone' },
      { code: 'slot-fed-twice', slotId: 'semi-2' },
    ]);
  });
});
