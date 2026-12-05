import { describe, expect, it } from 'vitest';
import { correctionFits, correctionLimits, storedBytes } from './correction-size.ts';

/** A document whose stored text is exactly `bytes` long. */
function documentOf(bytes: number) {
  // {"version": 1, "pad": "…"} is 25 bytes around the padding.
  return { version: 1, pad: 'x'.repeat(bytes - 25) };
}

describe('the most a correction keeps (step 2.327)', () => {
  it('measures a document as the database writes it as text', () => {
    // octet_length('{"a": 1, "b": [1, 2], "c": {"d": "é"}}'::jsonb::text) is 39.
    expect(storedBytes({ a: 1, b: [1, 2], c: { d: 'é' } })).toBe(39);
    expect(storedBytes(documentOf(100))).toBe(100);
    expect(storedBytes({ a: undefined, b: null })).toBe(storedBytes({ b: null }));
  });

  it('refuses a "before" over 4 MB and an "after" over 16 KB, and takes each at its limit', () => {
    const small = { version: 1 };
    expect(correctionFits({ before: documentOf(correctionLimits.before), after: small })).toBe(
      true,
    );
    expect(correctionFits({ before: documentOf(correctionLimits.before + 1), after: small })).toBe(
      false,
    );
    expect(correctionFits({ before: small, after: documentOf(correctionLimits.after) })).toBe(true);
    expect(correctionFits({ before: small, after: documentOf(correctionLimits.after + 1) })).toBe(
      false,
    );
  });
});
