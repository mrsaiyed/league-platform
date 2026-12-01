import { describe, expect, it } from 'vitest';
import { answersWho, whoAnsweredOptions, whoPreselected } from './who-answered.ts';

describe('who plays, preselected by the kind (step 2.277, S-255)', () => {
  it("a school league preselects under-18s over the league's stored adults", () => {
    expect(whoPreselected({ answered: false, saved: 'adult', kind: 'youth' })).toBe('youth');
  });

  it('an adult league preselects adults over the stored under-18s', () => {
    expect(whoPreselected({ answered: false, saved: 'youth', kind: 'adult' })).toBe('adult');
  });

  it('the admin answered the screen in this set-up: their own answer, never the kind', () => {
    expect(whoPreselected({ answered: true, saved: 'mixed', kind: 'youth' })).toBe('mixed');
    expect(whoPreselected({ answered: true, saved: 'youth', kind: 'adult' })).toBe('youth');
  });

  it('"I\'ll set it all myself" suggests nothing: what the league holds, else under-18s', () => {
    expect(whoPreselected({ answered: false, saved: 'adult', kind: null })).toBe('adult');
    expect(whoPreselected({ answered: false, saved: undefined, kind: null })).toBe('youth');
  });
});

describe('the answered mark', () => {
  const next = { home: false, step: 'divisions', query: {} } as const;

  it('is set only when the who-plays screen was saved and the set-up went on', () => {
    expect(answersWho({ step: 'who', intent: 'save' }, next)).toBe(true);
    expect(answersWho({ step: 'who', intent: 'save' }, { home: true })).toBe(true);
  });

  it('is not set by a skip, another screen, or a refused save', () => {
    expect(answersWho({ step: 'who', intent: 'skip' }, next)).toBe(false);
    expect(answersWho({ step: 'place', intent: 'save' }, next)).toBe(false);
    expect(
      answersWho(
        { step: 'who', intent: 'save' },
        { home: false, step: 'who', query: { problem: 'confirmation-needed' } },
      ),
    ).toBe(false);
  });

  it('is held only by the set-up address, out of scripts, for a day', () => {
    expect(whoAnsweredOptions('/x/admin/settings/setup', true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/x/admin/settings/setup',
      maxAge: 86400,
    });
  });
});
