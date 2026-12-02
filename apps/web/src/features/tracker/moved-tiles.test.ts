// Tiles that moved by themselves (step 2.279, fix 1; the review's M1): a substitution
// made elsewhere slides the court along, and the tiles that moved take no tap for a moment.
import { describe, expect, it } from 'vitest';
import {
  courtChanged,
  createMovedTileGuard,
  movedTileQuietMs,
  movedTiles,
  tilePlaces,
} from './moved-tiles.ts';
import { noLineupPicks } from './opened-game-storage.ts';
import { played, testRosters, tippedOff } from './scoring-test-game.test-helper.ts';
import { scoringView } from './scoring-view.ts';

describe('tiles that moved by themselves', () => {
  it('finds the court changed by a substitution, and every tile whose place differs', () => {
    const before = tilePlaces(scoringView(tippedOff(), testRosters, noLineupPicks));
    // #20 comes in for #7: the court reads 3, 5, 9, 11, 20 where it read 3, 5, 7, 9, 11.
    const game = played([{ type: 'sub', side: 'home', inId: 'h20', outId: 'h7' }], tippedOff());
    const after = tilePlaces(scoringView(game, testRosters, noLineupPicks));
    expect(courtChanged(before, after)).toBe(true);
    // #9 and #11 slid one place left; #20 came in; #7 went to the bench, where #13 slid (#21 kept its place).
    expect(movedTiles(before, after).sort()).toEqual(['h11', 'h13', 'h20', 'h7', 'h9']);
    // #3 and #5 stayed where they were, and the away team did not move at all.
    expect(movedTiles(before, after).some((id) => ['h3', 'h5'].includes(id))).toBe(false);
    expect(movedTiles(before, after).some((id) => id.startsWith('a'))).toBe(false);
  });

  it('does not count a play that moves nobody as a change of the court', () => {
    const before = tilePlaces(scoringView(tippedOff(), testRosters, noLineupPicks));
    const game = played([{ type: 'score', side: 'home', playerId: 'h7', points: 2 }], tippedOff());
    const after = tilePlaces(scoringView(game, testRosters, noLineupPicks));
    expect(courtChanged(before, after)).toBe(false);
    expect(movedTiles(before, after)).toEqual([]);
  });

  it('takes no tap on a moved tile for 600 ms, and takes it after', () => {
    const guard = createMovedTileGuard();
    expect(movedTileQuietMs).toBe(600);
    guard.moved(['h9'], 1000);
    expect(guard.ignores('h9', 1000)).toBe(true);
    expect(guard.ignores('h9', 1599)).toBe(true);
    expect(guard.ignores('h9', 1600)).toBe(false);
    expect(guard.ignores('h3', 1000)).toBe(false);
    // Moving again starts the while again.
    guard.moved(['h9'], 1500);
    expect(guard.ignores('h9', 2000)).toBe(true);
  });
});
