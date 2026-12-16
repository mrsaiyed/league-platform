import { describe, expect, it } from 'vitest';
import { createPlaceFinder } from './place-finder.ts';

const finder = createPlaceFinder();

describe('the place finder (T-1092)', () => {
  it('finds a known ZIP code, with ZIP+4 and spaces tolerated', () => {
    const found = finder.find(' 90210 ');
    expect(found.kind).toBe('found');
    if (found.kind !== 'found') return;
    expect(found.place.name).toBe('90210');
    expect(found.place.state).toBeNull();
    expect(found.place.point.lat).toBeGreaterThan(34);
    expect(found.place.point.lat).toBeLessThan(34.2);
    expect(finder.find('90210-1234')).toEqual(found);
  });

  it('does not find an unknown ZIP, a short one or an empty text', () => {
    expect(finder.find('00000')).toEqual({ kind: 'not-found' });
    expect(finder.find('9021')).toEqual({ kind: 'not-found' });
    expect(finder.find('   ')).toEqual({ kind: 'not-found' });
  });

  it('gives several choices for "Springfield" alone and one place for "Springfield, IL"', () => {
    const alone = finder.find('Springfield');
    expect(alone.kind).toBe('choices');
    if (alone.kind !== 'choices') return;
    const states = alone.choices.map((choice) => choice.state);
    expect(states.length).toBeGreaterThan(10);
    expect(states).toContain('IL');
    expect(states).toContain('MA');
    const illinois = finder.find('Springfield, IL');
    expect(illinois.kind).toBe('found');
    if (illinois.kind !== 'found') return;
    expect(illinois.place).toMatchObject({ name: 'Springfield', state: 'IL' });
    expect(illinois.place.point.lat).toBeCloseTo(39.78, 1);
    expect(finder.find('springfield,il')).toEqual(illinois);
    expect(finder.find('SPRINGFIELD , Il')).toEqual(illinois);
  });

  it('takes a town alone when only one state has it', () => {
    const found = finder.find('Rhinelander');
    expect(found).toMatchObject({ kind: 'found', place: { name: 'Rhinelander', state: 'WI' } });
  });

  it('does not find a town in the wrong state, a made-up town or a bad state', () => {
    expect(finder.find('Rhinelander, TX')).toEqual({ kind: 'not-found' });
    expect(finder.find('Qwertyville, TX')).toEqual({ kind: 'not-found' });
    expect(finder.find('Springfield, Illinois')).toEqual({ kind: 'not-found' });
    expect(finder.find(', IL')).toEqual({ kind: 'not-found' });
  });

  it('ignores accents and full stops, and drops the kind the Census adds ("city", "CDP")', () => {
    const found = finder.find('st. paul, mn');
    expect(found).toMatchObject({ kind: 'found', place: { name: 'St. Paul', state: 'MN' } });
    expect(finder.find('Abbeville city, AL').kind).toBe('not-found');
  });

  it('works over tables it is given, and reads them only when first asked', () => {
    let reads = 0;
    const small = createPlaceFinder(() => {
      reads += 1;
      return {
        zips: new Map([['12345', { lat: 1, lon: 2 }]]),
        towns: new Map([
          [
            'twin',
            [
              { name: 'Twin', state: 'AA', lat: 3, lon: 4 },
              { name: 'Twin', state: 'AA', lat: 5, lon: 6 },
            ],
          ],
        ]),
      };
    });
    expect(reads).toBe(0);
    expect(small.find('12345')).toMatchObject({ kind: 'found' });
    expect(small.find('Twin, AA').kind).toBe('choices');
    expect(small.find('Twin, BB')).toEqual({ kind: 'not-found' });
  });
});
