import { describe, expect, it } from 'vitest';
import { venueProblemKey, wrongVenueBox, wrongVenueFields, zipOfAddress } from './venue-answers.ts';

describe('a refused change to a venue or court', () => {
  it('finds the box the command would refuse, by its limits', () => {
    expect(wrongVenueBox({ name: '  ' })).toBe('name');
    expect(wrongVenueBox({ name: 'Gym', address: 'x'.repeat(301) })).toBe('address');
    expect(wrongVenueBox({ name: 'Gym', mapLink: 'http://maps.example.test' })).toBe('mapLink');
    expect(wrongVenueBox({ name: 'Gym', mapLink: 'https://maps.example.test/a' })).toBeUndefined();
  });
  it('marks that box and says why beside it', () => {
    const typed = { name: 'Gym', mapLink: 'javascript:alert(1)' };
    expect(wrongVenueFields('invalid-input', 'venue', typed)).toEqual(['mapLink']);
    expect(venueProblemKey('invalid-input', 'venue', typed)).toBe(
      'adminVenues.problem.invalid-map-link',
    );
    expect(wrongVenueFields('court-name-taken', 'court', {})).toEqual(['name']);
    expect(venueProblemKey('invalid-input', 'court')).toBe('adminVenues.problem.invalid-court');
  });
  it('tells someone putting one back to rename the other, and never shows a code', () => {
    expect(venueProblemKey('court-name-taken', 'other', {}, true)).toBe(
      'adminVenues.problem.restore-court-name-taken',
    );
    expect(venueProblemKey('court-has-games-to-come', 'other')).toBe(
      'adminVenues.problem.court-has-games-to-come',
    );
    expect(venueProblemKey('nothing-we-know', 'other')).toBe('adminVenues.problem.unknown');
  });
});

describe("a venue's ZIP code (step 2.354)", () => {
  it('is offered from an address that ends with five digits, and from no other', () => {
    expect(zipOfAddress('12 Elm St, Temple, TX 76501')).toBe('76501');
    expect(zipOfAddress('12 Elm St, Temple, TX 76501-1234 ')).toBe('76501');
    expect(zipOfAddress('76501')).toBe('76501');
    expect(zipOfAddress('Suite 123456')).toBeUndefined();
    expect(zipOfAddress('12345 Elm St')).toBeUndefined();
    expect(zipOfAddress(null)).toBeUndefined();
  });

  it('marks the ZIP box when it is not five digits, or not one we know', () => {
    expect(wrongVenueBox({ name: 'Gym', postalCode: '7650' })).toBe('postalCode');
    expect(wrongVenueBox({ name: 'Gym', postalCode: '76501' })).toBeUndefined();
    expect(wrongVenueFields('place-not-found', 'venue', { name: 'Gym' })).toEqual(['postalCode']);
    expect(venueProblemKey('invalid-input', 'venue', { name: 'Gym', postalCode: 'x' })).toBe(
      'adminVenues.problem.invalid-postal-code',
    );
    expect(venueProblemKey('place-not-found', 'venue')).toBe('adminVenues.problem.place-not-found');
  });
});
