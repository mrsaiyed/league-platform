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

  const lost = { away: { name: 'Bears', score: 0 }, home: { name: 'Hawks', score: 20 } };

  it('says a forfeit was decided by forfeit, not "Final" (review M1)', () => {
    expect(
      gamePreviewSentence(
        lost,
        truth({ state: 'forfeit', result: { home: 20, away: 0, decided: 'forfeit' } }),
        'L',
      ),
    ).toBe('Bears at Hawks was decided by forfeit. A game of L.');
  });

  it('says a reopened game is being corrected, with its result as it stood (review M2)', () => {
    expect(
      gamePreviewSentence(
        lost,
        truth({ state: 'being-corrected', result: { home: 20, away: 18, decided: 'final' } }),
        'L',
      ),
    ).toBe('Being corrected: Bears 18, Hawks 20 as it stood. A game of L.');
  });

  it('says a cancelled or a postponed game is so (review L7)', () => {
    expect(gamePreviewSentence(lost, truth({ state: 'cancelled' }), 'L')).toBe(
      'Bears at Hawks has been cancelled. A game of L.',
    );
    expect(gamePreviewSentence(lost, truth({ state: 'postponed' }), 'L')).toBe(
      'Bears at Hawks has been postponed. A game of L.',
    );
  });

  it('keeps a "$" or "%s" in a name as it is', () => {
    const odd = { away: { name: "A$'B" }, home: { name: '50%s' } };
    expect(gamePreviewSentence(odd, truth({}), '$& Club')).toBe("A$'B at 50%s, a game of $& Club.");
  });
});
