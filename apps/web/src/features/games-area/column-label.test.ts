import { describe, expect, it } from 'vitest';
import { columnLabel } from './column-label.ts';

describe('columnLabel', () => {
  it('names 2-pointers made in words, not by its key (step 2.186)', () => {
    expect(columnLabel('fg2')).toEqual({ full: '2-pointers made', short: '2PM' });
  });

  it('names the other columns as the statistics pages do', () => {
    expect(columnLabel('fg3')).toEqual({ full: '3-pointers made', short: '3PM' });
    expect(columnLabel('points')).toEqual({ full: 'Points', short: 'PTS' });
  });
});
