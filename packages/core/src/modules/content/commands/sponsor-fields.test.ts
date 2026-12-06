// What a sponsor's fields may hold (step 2.283, T-935), with its test beside it (step 2.334).
import { describe, expect, it } from 'vitest';
import {
  sponsorLink,
  sponsorLinkMax,
  sponsorLinkPattern,
  sponsorName,
  sponsorTier,
} from './sponsor-fields.ts';

describe('sponsor fields', () => {
  it('trims a tier and a name and refuses empty ones and over-long ones', () => {
    expect(sponsorTier.parse('  Gold ')).toBe('Gold');
    expect(sponsorName.parse(' Made-up Co ')).toBe('Made-up Co');
    for (const bad of ['', '   ']) {
      expect(sponsorTier.safeParse(bad).success).toBe(false);
      expect(sponsorName.safeParse(bad).success).toBe(false);
    }
    expect(sponsorTier.safeParse('x'.repeat(61)).success).toBe(false);
    expect(sponsorName.safeParse('x'.repeat(81)).success).toBe(false);
  });

  it('keeps an http or https address, and turns an empty box into no link', () => {
    expect(sponsorLink.parse(' https://example.test/a ')).toBe('https://example.test/a');
    expect(sponsorLink.parse('HTTP://example.test')).toBe('HTTP://example.test');
    expect(sponsorLink.parse('   ')).toBeNull();
    expect(sponsorLink.parse(null)).toBeNull();
  });

  it('refuses other schemes, spaces, control characters and a long address', () => {
    for (const bad of [
      'javascript:alert(1)',
      'ftp://example.test',
      'https://exa mple.test',
      'https://example.test/\u0085x',
      'https://example.test/\u0000',
      `https://example.test/${'a'.repeat(sponsorLinkMax)}`,
    ]) {
      expect(sponsorLink.safeParse(bad).success, bad).toBe(false);
    }
    expect(sponsorLinkPattern.test('https://example.test/\u007f')).toBe(false);
  });
});
