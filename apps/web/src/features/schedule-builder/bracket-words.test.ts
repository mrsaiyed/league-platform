import { describe, expect, it } from 'vitest';
import {
  bracketField,
  bracketProblemKey,
  fourTeamLayout,
  layoutOf,
  sideOf,
  sideValue,
  slotName,
} from './bracket-words.ts';

const team = '01900000-0000-7000-8000-0000000d0001';
const game = '01900000-0000-7000-8000-0000000c0001';

describe('the bracket form', () => {
  it('reads each side back as it was written', () => {
    for (const side of [
      { kind: 'open' },
      { kind: 'seed', seed: 3 },
      { kind: 'team', teamId: team },
      { kind: 'winner', round: 1, position: 2 },
    ] as const) {
      expect(sideOf(sideValue(side))).toEqual(side);
    }
    expect(sideOf('seed:0')).toBeUndefined();
    expect(sideOf('winner:7-1')).toBeUndefined();
    expect(sideOf('somebody')).toBeUndefined();
  });

  it('sends the rows that have a place, and refuses a row that is not a drawn choice', () => {
    const fields = {
      [bracketField(0, 'place')]: '2-1',
      [bracketField(0, 'home')]: 'winner:1-1',
      [bracketField(0, 'away')]: `team:${team}`,
      [bracketField(0, 'game')]: game,
      [bracketField(1, 'place')]: '',
      [bracketField(1, 'home')]: 'seed:1',
    };
    expect(layoutOf(fields)).toEqual([
      {
        round: 2,
        position: 1,
        home: { kind: 'winner', round: 1, position: 1 },
        away: { kind: 'team', teamId: team },
        gameId: game,
      },
    ]);
    expect(layoutOf({ ...fields, [bracketField(0, 'home')]: 'seed:x' })).toBeUndefined();
    expect(layoutOf({ ...fields, [bracketField(0, 'place')]: '9-9' })).toBeUndefined();
  });

  it('names the slots from the last column back', () => {
    const names = fourTeamLayout.map((s) => slotName(s, fourTeamLayout));
    expect(names).toEqual(['Semifinal 1', 'Semifinal 2', 'Final']);
    const eight = [
      ...[1, 2, 3, 4].map((position) => ({ round: 1, position })),
      { round: 2, position: 1 },
      { round: 2, position: 2 },
      { round: 3, position: 1 },
    ];
    expect(slotName({ round: 1, position: 4 }, eight)).toBe('Bracket game 1.4');
  });

  it('says every refusal of the command in its own words', () => {
    expect(bracketProblemKey('bracket-unsound')).toBe(
      'schedule.admin.bracket.problem.bracket-unsound',
    );
    expect(bracketProblemKey('something-new')).toBe('schedule.admin.bracket.problem.unknown');
  });
});
