import { boxScoreColumns } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { columnLabel } from './column-label.ts';
import { trackedGridColumns } from './tracked-grid.ts';

describe('columnLabel', () => {
  it('names 2-pointers made in words, not by its key (step 2.186)', () => {
    expect(columnLabel('fg2')).toEqual({ full: '2-pointers made', short: '2PM' });
  });

  it('names the other columns as the statistics pages do', () => {
    expect(columnLabel('fg3')).toEqual({ full: '3-pointers made', short: '3PM' });
    expect(columnLabel('points')).toEqual({ full: 'Points', short: 'PTS' });
  });

  // Step 2.327 (gap 1): the tracked grid headed its 2-point column "fg2" (2.247); fixed by
  // step 2.186's columnLabel. Every column either grid can draw is named from the message
  // files, never by its key.
  it('names every column of the box score grid and the tracked grid in words', () => {
    const sets = ['points-only', 'points-fouls', 'standard', 'standard-turnovers', 'full'] as const;
    const keys = new Set([
      ...sets.flatMap((set) => boxScoreColumns(set).statKeys),
      ...trackedGridColumns(['turnovers']),
    ]);
    expect([...keys].sort()).toEqual(
      [
        'assists',
        'blocks',
        'fg1',
        'fg2',
        'fg3',
        'fouls',
        'points',
        'rebounds',
        'steals',
        'turnovers',
      ].sort(),
    );
    for (const key of keys) {
      const { full, short } = columnLabel(key);
      expect([key, full, short].filter((text) => text === key || text === '')).toEqual([key]);
    }
  });
});
