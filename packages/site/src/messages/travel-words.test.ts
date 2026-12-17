import { roughMinutesByCar, roundedMiles } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { translatorFrom } from './translate.ts';
import { en } from './en.ts';
import { aboutMiles, roughTimeByCar } from './travel-words.ts';

const t = translatorFrom('en', { en });
const miles = (n: number) => aboutMiles(t, n);
const time = (n: number) => roughTimeByCar(t, n);

describe('miles in words, from the message files (S-406, T-1142)', () => {
  it('says the whole number under 10 and the nearest 5 from 10', () => {
    expect(miles(7)).toBe('about 7 miles');
    expect(miles(7.4)).toBe('about 7 miles');
    expect(miles(36.0)).toBe('about 35 miles');
    expect(miles(76.6)).toBe('about 75 miles');
    expect(miles(1)).toBe('about 1 mile');
    expect(miles(0.2)).toBe('under a mile');
    expect(roundedMiles(12.4)).toBe(10);
  });
});

describe('a rough time by car (S-414, S-421)', () => {
  it('says 76.6 miles is roughly 2 hours and 36.0 roughly 1 hour', () => {
    expect(time(76.6)).toBe('roughly 2 hours by car');
    expect(time(36.0)).toBe('roughly 1 hour by car');
  });

  it('is to the nearest 5 minutes under an hour', () => {
    expect(roughMinutesByCar(7)).toBe(10);
    expect(time(7)).toBe('roughly 10 minutes by car');
    expect(time(20)).toBe('roughly 35 minutes by car');
  });

  it('is to the quarter hour from an hour, said in words', () => {
    expect(time(45)).toBe('roughly an hour and a quarter by car');
    expect(time(50)).toBe('roughly an hour and a half by car');
    expect(time(65)).toBe('roughly an hour and three quarters by car');
    expect(time(90)).toBe('roughly 2 and a half hours by car');
    expect(time(100)).toBe('roughly 2 and three quarters hours by car');
    expect(time(110)).toBe('roughly 3 hours by car');
    expect(time(115)).toBe('roughly 3 and a quarter hours by car');
  });
});
