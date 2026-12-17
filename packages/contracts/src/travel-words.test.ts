import { describe, expect, it } from 'vitest';
import { roughMinutesByCar, roundedMiles } from './travel-words.ts';

describe('miles as said (S-406)', () => {
  it('are the whole number under 10 and the nearest 5 from 10', () => {
    expect(roundedMiles(7.4)).toBe(7);
    expect(roundedMiles(36.0)).toBe(35);
    expect(roundedMiles(76.6)).toBe(75);
    expect(roundedMiles(12.4)).toBe(10);
    expect(roundedMiles(12.5)).toBe(15);
    expect(roundedMiles(Number.NaN)).toBe(0);
    expect(roundedMiles(-3)).toBe(0);
  });
});

describe('a rough time by car in minutes (S-414, S-421)', () => {
  it('is to the nearest 5 under an hour and the quarter hour from an hour', () => {
    expect(roughMinutesByCar(7)).toBe(10);
    expect(roughMinutesByCar(0.2)).toBe(5);
    expect(roughMinutesByCar(36.0)).toBe(60);
    expect(roughMinutesByCar(76.6)).toBe(120);
    expect(roughMinutesByCar(45)).toBe(75);
  });
});
