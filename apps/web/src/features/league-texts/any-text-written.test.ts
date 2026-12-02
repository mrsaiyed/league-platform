import { describe, expect, it } from 'vitest';
import { anyTextWritten } from './any-text-written.ts';

const none = { description: null, about: null, rules: null, contactLink: null };

describe('anyTextWritten', () => {
  it('is false with no text written, whether or not the email is ticked', () => {
    // As the settings page reads them: the four texts and the tick together.
    const unticked = { ...none, showContactEmail: false };
    const ticked = { ...none, showContactEmail: true };
    expect(anyTextWritten(unticked)).toBe(false);
    expect(anyTextWritten(ticked)).toBe(false);
  });

  it('is true when any one of the four texts is written', () => {
    for (const key of ['description', 'about', 'rules', 'contactLink'] as const) {
      expect(anyTextWritten({ ...none, [key]: 'Written' })).toBe(true);
    }
  });
});
