import { describe, expect, it } from 'vitest';
import { t } from '../../server/messages.ts';
import {
  erasureRefusalText,
  notPutBackText,
  peopleRefusalText,
  tableReviewRefusalText,
} from './refusal-text.ts';

describe('the sentence a refused People form says', () => {
  it('names who was not removed', () => {
    const said = peopleRefusalText('remove_person', 'not-confirmed', 'Ada Lovell');
    expect(said.startsWith('Not removed: Ada Lovell. ')).toBe(true);
    expect(said).not.toContain('{');
  });

  it('says "Not removed." when the name could not be read, and never "Not saved"', () => {
    const said = peopleRefusalText('remove_person', 'person-on-roster');
    expect(said.startsWith('Not removed. ')).toBe(true);
    expect(peopleRefusalText('remove_person', 'no-such-code', '')).toMatch(/^Not removed\. /);
  });

  it('keeps "Not saved." for a save, with the command\'s own words or the general ones', () => {
    expect(peopleRefusalText('update_person', 'invalid-input').startsWith('Not saved. ')).toBe(
      true,
    );
    expect(peopleRefusalText('update_person', 'no-such-code')).not.toContain('{');
  });

  // No browser test makes "Put them back" refuse: putting back someone already back is
  // answered as done, and the two refusals (their sign-in taken by another person, or
  // they are gone from the bin) cannot be made from the screens (step 2.155 part 5).
  it('names who was not put back, with why', () => {
    expect(notPutBackText('notPutBack.person-profile-taken', 'Ada Lovell')).toBe(
      `Not put back: Ada Lovell. ${t('error.leagues.restore_person.person-profile-taken')}`,
    );
    expect(notPutBackText('notPutBack.person-not-found', 'Ada Lovell')).toBe(
      `Not put back: Ada Lovell. ${t('error.leagues.restore_person.person-not-found')}`,
    );
  });

  it('says "Not put back." when the bin no longer lists them, and nothing for other notices', () => {
    expect(notPutBackText('notPutBack.person-not-found', undefined)).toBe(
      `Not put back. ${t('error.leagues.restore_person.person-not-found')}`,
    );
    expect(notPutBackText('notPutBack.person-not-found', '')).toBe(
      `Not put back. ${t('error.leagues.restore_person.person-not-found')}`,
    );
    expect(notPutBackText('removed', 'Ada Lovell')).toBeUndefined();
  });
});

describe('the sentence a refused erasure says (step 2.114)', () => {
  it("says the permission's own words for the command's not-allowed, and already-erased apart", () => {
    expect(erasureRefusalText('not-allowed')).toBe(t('adminPeople.erase.refused.forbidden'));
    expect(erasureRefusalText('not-allowed')).toContain('Only the league’s owner and admins');
    expect(erasureRefusalText('already-erased')).toBe(
      t('adminPeople.erase.refused.already-erased'),
    );
    expect(erasureRefusalText('already-erased')).not.toBe(t('adminPeople.erase.refused.other'));
    expect(erasureRefusalText('something-else')).toBe(t('adminPeople.erase.refused.other'));
  });
});

describe('the sentence a refused review of a walk-up says (step 2.71)', () => {
  it('says plainly why a walk-up with a box score line stays out of the bin (S-261)', () => {
    expect(tableReviewRefusalText('bin_table_player', 'has-lines')).toBe(
      'Not sent to the bin. This player has numbers in a game, so they stay. Give them a name or confirm them instead.',
    );
  });

  it('says why a confirm was refused, with the general words for a code it has none for', () => {
    expect(tableReviewRefusalText('review_table_player', 'needs-name-or-number')).toBe(
      'Not confirmed. Type a name to save, or confirm the player as they are.',
    );
    expect(tableReviewRefusalText('review_table_player', 'no-such-code')).toMatch(
      /^Not confirmed\. [^{]+$/,
    );
  });
});
