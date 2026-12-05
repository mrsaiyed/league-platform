import { describe, expect, it } from 'vitest';
import { signedOutWords } from './signed-out-words.ts';

describe('the words of "You are signed out." (step 2.176 part 2)', () => {
  it('come from the address alone, for a sign-out notice only', () => {
    expect(signedOutWords('/north-valley/standings?notice=signedOut')).toBe('You are signed out.');
    expect(signedOutWords('/north-valley?notice=signedOutEverywhere')).toBe(
      'You are signed out on every device that used your account.',
    );
    expect(signedOutWords('/north-valley')).toBeNull();
    expect(signedOutWords('/north-valley?notice=invited')).toBeNull();
  });
});
