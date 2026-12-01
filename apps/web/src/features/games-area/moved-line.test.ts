import { describe, expect, it } from 'vitest';
import { earlierGamesPageSize } from '@srleagues/core';
import { movedLineOf } from './moved-line.ts';

// Twenty-one earlier games, newest first: the page shows the newest twenty.
const earlier = Array.from({ length: earlierGamesPageSize + 1 }, (_, i) => `g${100 - i}`);
const firstPage = earlier.slice(0, earlierGamesPageSize);
const gameHref = '/a-league/admin/games/g80';

describe('movedLineOf (step 2.264, fix 1)', () => {
  it('links to the game under Earlier games when the page shows it', () => {
    expect(
      movedLineOf({
        said: 'final',
        gameId: 'g99',
        earlierIds: firstPage,
        onPage: true,
        foundOff: false,
        gameHref: '/a-league/admin/games/g99',
      }),
    ).toEqual({ to: 'earlier', href: '#game-g99' });
  });

  it('a game made final older than the newest twenty: its own page, never #earlier', () => {
    const oldest = earlier.at(-1) ?? '';
    expect(firstPage).not.toContain(oldest);
    const line = movedLineOf({
      said: 'final',
      gameId: oldest,
      earlierIds: firstPage,
      onPage: false,
      foundOff: true,
      gameHref,
    });
    expect(line).toEqual({ to: 'off-page', href: gameHref });
    expect(line?.href).not.toContain('#earlier');
  });

  it('a forfeit is told the same way', () => {
    expect(
      movedLineOf({
        said: 'forfeit',
        gameId: 'g1',
        earlierIds: firstPage,
        onPage: false,
        foundOff: true,
        gameHref,
      }),
    ).toEqual({ to: 'off-page', href: gameHref });
  });

  it('says nothing of a move for any other save, or a game not found', () => {
    const base = { gameId: 'g1', earlierIds: firstPage, onPage: false, gameHref };
    expect(movedLineOf({ ...base, said: 'postpone', foundOff: true })).toBeUndefined();
    expect(movedLineOf({ ...base, said: 'final', foundOff: false })).toBeUndefined();
    expect(movedLineOf({ ...base, said: 'final', onPage: true, foundOff: true })).toBeUndefined();
  });
});
