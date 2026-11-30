import { describe, expect, it } from 'vitest';
import { westernDigits } from './western-digits.ts';

describe('westernDigits', () => {
  it('reads Eastern Arabic, Persian, Devanagari, Bengali and full-width digits as 0 to 9', () => {
    expect(westernDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(westernDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
    expect(westernDigits('०१२३४५६७८९')).toBe('0123456789');
    expect(westernDigits('০১২৩৪৫৬৭৮৯')).toBe('0123456789');
    expect(westernDigits('０１２３４５６７８９')).toBe('0123456789');
    expect(westernDigits(' ٣0３ ')).toBe(' 303 ');
  });

  it('leaves everything else as it was', () => {
    for (const text of ['', '42', '1-2', '8o', 'seven', '٫', '/', ':', '⁰', '①']) {
      expect(westernDigits(text)).toBe(text);
    }
  });
});
