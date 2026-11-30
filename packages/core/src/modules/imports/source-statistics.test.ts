import { describe, expect, it } from 'vitest';
import {
  sourceStatisticsHeld,
  sourceStatisticsSet,
  statisticsShownBy,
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

  it('counts 2-pointers as shown with 3-pointers and free throws', () => {
    expect(statisticsShownBy('standard')).toContain('fg2');
    expect(statisticsShownBy('points-fouls')).toEqual(['points', 'fouls']);
  });
});
