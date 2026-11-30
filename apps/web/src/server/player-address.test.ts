import { describe, expect, it } from 'vitest';
import { playerAddressUnder, playerPageHref } from './player-address.ts';

const north = '018f0000-0000-7000-8000-000000000001';
const south = '018f0000-0000-7000-8000-000000000002';
const person = '018f1234-5678-7abc-8def-0123456789ab';

describe('a player page address (T-759)', () => {
  const address = playerAddressUnder('a made-up secret for these tests');

  it('reads back to the person in the same league, and carries no part of the id', () => {
    const sealed = address.sealedOf(north, person);
    expect(sealed).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(address.personOf(north, sealed ?? '')).toBe(person);
    expect(sealed?.toLowerCase()).not.toContain('018f');
    expect(address.sealedOf(north, person.toUpperCase())).toBe(sealed);
  });

  it('is another address in another league, and reads to no one there', () => {
    const sealed = address.sealedOf(north, person) ?? '';
    expect(address.sealedOf(south, person)).not.toBe(sealed);
    expect(address.personOf(south, sealed)).not.toBe(person);
  });

  it('is another address under another secret', () => {
    const other = playerAddressUnder('another made-up secret');
    expect(other.sealedOf(north, person)).not.toBe(address.sealedOf(north, person));
  });

  it('makes nothing of a value that is no id, and reads nothing from a malformed address', () => {
    expect(address.sealedOf(north, 'not-an-id')).toBeUndefined();
    expect(address.personOf(north, person)).toBeUndefined();
    expect(address.personOf(north, 'short')).toBeUndefined();
    expect(address.personOf(north, 'a'.repeat(22))).toBeUndefined();
  });
});

describe("a name's link to the player's page (S-199)", () => {
  const league = { id: north, slug: 'north-valley' };

  it('links a child only when the admin chose pages on, never by the starting setting', () => {
    const byStart = playerPageHref(league, 'onByStart');
    const byChoice = playerPageHref(league, 'onByChoice');
    expect(byStart?.(person, false)).toMatch(/^\/north-valley\/players\/[A-Za-z0-9_-]{22}$/);
    expect(byStart?.(person, true)).toBeUndefined();
    expect(byChoice?.(person, true)).toBe(byChoice?.(person, false));
    expect(byChoice?.(person, true)).toBeDefined();
    expect(playerPageHref(league, 'off')).toBeUndefined();
  });
});
