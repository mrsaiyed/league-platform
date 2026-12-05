import { describe, expect, it } from 'vitest';
import { t } from '../../server/messages.ts';
import { playoffProblemKey } from './playoff-words.ts';

// Every refusal standings.mark_playoff_round gives (written here by hand, not taken from
// core) is said with its own sentence; anything else with the general one.
const codes = [
  'invalid-input',
  'not-allowed',
  'reason-needed',
  'round-has-no-games',
  'round-has-overturned-game',
  'round-not-found',
  'season-archived',
  'season-not-found',
];

describe('playoffProblemKey', () => {
  it.each(codes)('says %s with its own sentence', (code) => {
    const key = playoffProblemKey(code);
    expect(key).toBe(`schedule.admin.playoffs.problem.${code}`);
    expect(t(key)).not.toBe(t('schedule.admin.playoffs.problem.unknown'));
    expect(t(key)).not.toContain('schedule.admin');
  });

  it('says a refusal it does not know with the general sentence', () => {
    expect(playoffProblemKey('stage-full')).toBe('schedule.admin.playoffs.problem.unknown');
    expect(t(playoffProblemKey('stage-full'))).toBe('That was not saved. Try again.');
  });
});
