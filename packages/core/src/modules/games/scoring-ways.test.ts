import { describe, expect, it } from 'vitest';
import { liveScoringOffered } from './scoring-ways.ts';

const today = '2026-12-01';
const at = (status: string, day: string, startsAt: string | null = `${day}T18:00:00Z`) => ({
  status,
  day,
  startsAt,
});

describe('liveScoringOffered (S-222)', () => {
  it('offers Live on a game of today and of a day ahead', () => {
    expect(liveScoringOffered(at('scheduled', today), today)).toBe(true);
    expect(liveScoringOffered(at('scheduled', '2026-12-05'), today)).toBe(true);
  });

  it('never offers Live on a game still to play whose day has passed', () => {
    expect(liveScoringOffered(at('scheduled', '2026-11-30'), today)).toBe(false);
  });

  it('offers Live on a game with no date yet', () => {
    expect(liveScoringOffered(at('scheduled', '', null), today)).toBe(true);
  });

  it('keeps Live on a game being played, even one started on an earlier day (S-46)', () => {
    expect(liveScoringOffered(at('live', '2026-11-30'), today)).toBe(true);
  });

  it('never offers Live on a game over, put off or called off', () => {
    for (const status of ['final', 'forfeit', 'postponed', 'cancelled']) {
      expect(liveScoringOffered(at(status, today), today)).toBe(false);
    }
  });
});
