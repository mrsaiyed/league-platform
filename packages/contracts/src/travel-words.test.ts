import { describe, expect, it } from 'vitest';
import { aboutMiles, roughMinutesByCar, roughTimeByCar, roundedMiles } from './travel-words.ts';

describe('miles in words (S-406)', () => {
  it('says the whole number under 10 and the nearest 5 from 10', () => {
    expect(aboutMiles(7)).toBe('about 7 miles');
    expect(aboutMiles(7.4)).toBe('about 7 miles');
    expect(aboutMiles(36.0)).toBe('about 35 miles');
    expect(aboutMiles(76.6)).toBe('about 75 miles');
    expect(aboutMiles(1)).toBe('about 1 mile');
    expect(aboutMiles(0.2)).toBe('under a mile');
    expect(roundedMiles(12.4)).toBe(10);
    expect(roundedMiles(12.5)).toBe(15);
    expect(roundedMiles(Number.NaN)).toBe(0);
    expect(roundedMiles(-3)).toBe(0);
  });
});

describe('a rough time by car (S-414, S-421)', () => {
  it('says 76.6 miles is roughly 2 hours and 36.0 roughly 1 hour', () => {
    expect(roughTimeByCar(76.6)).toBe('roughly 2 hours by car');
    expect(roughTimeByCar(36.0)).toBe('roughly 1 hour by car');
  });

  it('is to the nearest 5 minutes under an hour', () => {
    expect(roughMinutesByCar(7)).toBe(10);
    expect(roughTimeByCar(7)).toBe('roughly 10 minutes by car');
    expect(roughTimeByCar(20)).toBe('roughly 35 minutes by car');
    expect(roughMinutesByCar(1)).toBe(5);
    expect(roughMinutesByCar(0.2)).toBe(5);
  });

  it('is to the quarter hour from an hour, said in words', () => {
    expect(roughTimeByCar(45)).toBe('roughly an hour and a quarter by car');
    expect(roughTimeByCar(50)).toBe('roughly an hour and a half by car');
    expect(roughTimeByCar(65)).toBe('roughly an hour and three quarters by car');
    expect(roughTimeByCar(90)).toBe('roughly 2 and a half hours by car');
    expect(roughTimeByCar(100)).toBe('roughly 2 and three quarters hours by car');
    expect(roughTimeByCar(110)).toBe('roughly 3 hours by car');
    expect(roughTimeByCar(115)).toBe('roughly 3 and a quarter hours by car');
  });
});
