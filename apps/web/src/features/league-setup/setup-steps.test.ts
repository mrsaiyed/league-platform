import { sports } from '@srleagues/contracts';
import { en } from '@srleagues/site';
import { describe, expect, it } from 'vitest';
import { countOf, nextSetupStep, setupStepNumber, setupStepOf } from './setup-steps.ts';

describe('the set-up screens', () => {
  it('starts with the type question and ends with the game rules', () => {
    expect(setupStepOf(undefined)).toBe('type');
    expect(setupStepOf('nonsense')).toBe('type');
    expect(nextSetupStep('type')).toBe('place');
    expect(nextSetupStep('place')).toBe('who');
    expect(nextSetupStep('who')).toBe('divisions');
    expect(nextSetupStep('divisions')).toBe('rules');
    expect(nextSetupStep('rules')).toBeNull();
    expect(setupStepNumber('divisions')).toEqual({ at: 4, of: 5 });
  });

  it('reads a typed count inside its limits, and nothing typed as nothing', () => {
    expect(countOf('3', 0, 12)).toBe(3);
    expect(countOf(' 40 ', 0, 12)).toBe(12);
    expect(countOf('1', 2, 400)).toBe(2);
    expect(countOf('', 0, 12)).toBeUndefined();
    expect(countOf('-1', 0, 12)).toBeUndefined();
    expect(countOf('2.5', 0, 12)).toBeUndefined();
  });

  it('has a name in the message files for every sport of the list (step 2.290 review L5)', () => {
    const missing = sports
      .map((sport) => `leagueSetup.sport.${sport.key}`)
      .filter((key) => !Object.hasOwn(en, key));
    expect(missing).toEqual([]);
  });
});
