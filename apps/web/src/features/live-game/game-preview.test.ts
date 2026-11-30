import type { PublicGameTruth } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { gamePreviewSentence } from './game-preview.ts';

const board = { away: { name: 'Lions', score: 41 }, home: { name: 'Hawks', score: 38 } };
const truth = (over: Partial<PublicGameTruth>): PublicGameTruth => ({
  state: 'upcoming',
  result: null,
  endedAt: null,
  ...over,
});

describe('a game link preview (step 2.134)', () => {
  it('gives both teams, the final score and the league once decided', () => {
    expect(
      gamePreviewSentence(
        board,
        truth({ state: 'final', result: { away: 50, home: 48, decided: 'final' } }),
        'North Valley',
      ),
    ).toBe('Final: Lions 50, Hawks 48. A game of North Valley.');
  });

  it('gives the score as it stands while the game is under way', () => {
    expect(gamePreviewSentence(board, truth({ state: 'live' }), 'North Valley')).toBe(
      'Under way: Lions 41, Hawks 38. A game of North Valley.',
    );
  });

  it('gives the two teams alone before the game, and while it is corrected with no result', () => {
    expect(gamePreviewSentence(board, truth({}), 'North Valley')).toBe(
      'Lions at Hawks, a game of North Valley.',
    );
    expect(
      gamePreviewSentence(
        { away: { name: 'Lions', score: null }, home: { name: 'Hawks', score: null } },
        truth({ state: 'live' }),
        'North Valley',
      ),
    ).toBe('Lions at Hawks, a game of North Valley.');
  });
});
