// Step 2.167: which leagues are locked, the sentence under their banner, and how a
// refusal there is worded. Expected values written by hand, never read from core.
import { lockedRefusalKey, describe, expect, it } from 'vitest';
import { catalogs } from '@srleagues/site';
import {
  leagueLocked,
  lockedLineKey,
  lockedRefusalCode,
  lockedRefusalKey,
} from './league-locked.ts';

const english = catalogs['en'] ?? {};

describe('a league that cannot be changed (step 2.167)', () => {
  it('is locked when archived or suspended, and only then', () => {
    expect(leagueLocked('archived')).toBe(true);
    expect(leagueLocked('suspended')).toBe(true);
    expect(leagueLocked('live')).toBe(false);
    expect(leagueLocked('draft')).toBe(false);
  });

  it('says one sentence under the banner, naming its state', () => {
    expect(english[lockedLineKey('archived') ?? '']).toBe(
      'This league is archived, so nothing here can be changed until it is un-archived.',
    );
    expect(english[lockedLineKey('suspended') ?? '']).toBe(
      'This league has been taken down, so nothing here can be changed.',
    );
    expect(lockedLineKey('live')).toBeNull();
    expect(lockedLineKey('draft')).toBeNull();
  });

  it('words a "not allowed" in a locked league by its state, and nothing else', () => {
    expect(lockedRefusalCode('not-allowed', 'archived')).toBe('league-archived');
    expect(lockedRefusalCode('not-allowed', 'suspended')).toBe('league-suspended');
    expect(lockedRefusalCode('not-allowed', 'live')).toBe('not-allowed');
    expect(lockedRefusalCode('not-allowed', 'draft')).toBe('not-allowed');
    expect(lockedRefusalCode('changed-since-read', 'archived')).toBe('changed-since-read');
  });

  it('has the words for each place a refusal is said', () => {
    for (const key of [
      'error.league-archived',
      'error.league-suspended',
      'admin.games.error.league-archived',
      'admin.games.error.league-suspended',
    ]) {
      expect(english[key], key).toMatch(
        /so nothing here can be changed( until it is un-archived)?\.$/,
      );
    }
  });
  it("words an area's refusal by the league's state, only when locked (fix 1)", () => {
    expect(lockedRefusalKey('not-allowed', 'archived')).toBe('error.league-archived');
    expect(lockedRefusalKey('not-allowed', 'suspended')).toBe('error.league-suspended');
    expect(lockedRefusalKey('not-allowed', 'live')).toBeUndefined();
    expect(lockedRefusalKey('venue-name-taken', 'archived')).toBeUndefined();
  });
});
