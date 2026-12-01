import { describe, expect, it } from 'vitest';
import {
  sourceStatisticsHeld,
  sourceStatisticsSet,
  sourceStatisticsNamed,
  sourceStatisticsOfSeason,
  sourceSeasonStatistics,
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

describe('what one season of the export holds (step 2.275, S-244, T-841)', () => {
  const definitions = held('points', 'minutes', '2s_made', 'fouls').statDefinitions;
  const game = (id: string, seasonId: string) => ({ id, seasonId });
  const stat = (gameId: string, statDefinitionId: string, value: number) => ({
    gameId,
    statDefinitionId,
    value,
  });
  const data = {
    statDefinitions: definitions,
    games: [game('g1', 'early'), game('g2', 'later'), game('g3', 'unplayed')],
    gameStats: [
      stat('g1', '0', 6),
      stat('g1', '1', 20),
      stat('g2', '0', 8),
      stat('g2', '2', 4),
      // A minutes row of 0 is no minutes kept.
      stat('g2', '1', 0),
      // A fouls row of 0 is a real value: fouls kept (fix 1, M2).
      stat('g2', '3', 0),
    ],
  };
  const slugs = (seasonId: string) =>
    sourceStatisticsOfSeason(data, { sourceId: seasonId }).statDefinitions.map((d) => d.slug);

  it('keeps only the statistics its own games have values of', () => {
    expect(slugs('early')).toEqual(['points', 'minutes']);
    expect(slugs('later')).toEqual(['points', '2s_made', 'fouls']);
    expect(
      sourceStatisticsHeld(sourceStatisticsOfSeason(data, { sourceId: 'later' })).minutes,
    ).toBe(false);
  });

  it('keeps every statistic the export defines for a season with no values yet', () => {
    expect(slugs('unplayed')).toEqual(['points', 'minutes', '2s_made', 'fouls']);
  });

  it('gives the current season no minutes when its played games hold none (S-244, fix 2)', () => {
    // 'later' stands for the source's current season: the rule is the same as a finished one's.
    expect(sourceSeasonStatistics('points-only', data, { sourceId: 'later' }).named).not.toContain(
      'minutes',
    );
  });
});
