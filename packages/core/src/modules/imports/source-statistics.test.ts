import { describe, expect, it } from 'vitest';
import {
  sourceStatisticsHeld,
  sourceStatisticsSet,
  sourceStatisticsNamed,
} from './source-statistics.ts';

const held = (...slugs: string[]) => ({
  statDefinitions: slugs.map((slug, i) => ({
    id: String(i),
    name: slug,
    slug,
    unit: null,
    sortOrder: i,
    scope: 'game',
  })),
});

describe('the statistics a transferred season keeps (step 2.273, S-239)', () => {
  it('reads the columns the source holds, minutes apart', () => {
    expect(sourceStatisticsHeld(held('points', '2s_made', 'minutes', 'dunks'))).toEqual({
      keys: ['points', 'fg2'],
      minutes: true,
    });
  });

  it('widens the starting set to hold every column the source does, never narrows it', () => {
    const all = held('points', '3s_made', '2s_made', '1s_made', 'fouls', 'minutes');
    expect(sourceStatisticsSet('points-fouls', all)).toBe('standard');
    expect(sourceStatisticsSet('points-only', held('points', 'minutes'))).toBe('standard');
    expect(sourceStatisticsSet('points-only', held('points', 'fouls'))).toBe('points-fouls');
    expect(sourceStatisticsSet('full', all)).toBe('full');
    expect(sourceStatisticsSet('points-fouls', held('points'))).toBe('points-fouls');
  });

  it('names 2-pointers beside 3-pointers and minutes first when the export holds them', () => {
    const all = held('points', '3s_made', '2s_made', '1s_made', 'fouls', 'minutes');
    expect(sourceStatisticsNamed('standard', all)).toEqual([
      'minutes',
      'points',
      'fg3',
      'fg2',
      'fg1',
      'fouls',
    ]);
    expect(sourceStatisticsNamed('points-only', held('points', 'minutes'))).toEqual([
      'minutes',
      'points',
    ]);
    // Nothing the set does not keep already: the season keeps no list of its own.
    expect(sourceStatisticsNamed('standard', held('points', '3s_made', 'fouls'))).toEqual([]);
  });
});
