// Tiles that moved by themselves (step 2.279, fix 1; the review's M1): a substitution
// made elsewhere slides the court along, and the tiles that moved take no tap for a moment.
import { describe, expect, it } from 'vitest';
import {
  courtChanged,
  createMovedTileGuard,
  markingOwnChanges,
  movedTileQuietMs,
  movedTiles,
  tilePlaces,
} from './moved-tiles.ts';
import { noLineupPicks } from './opened-game-storage.ts';
import { played, testRosters, tippedOff } from './scoring-test-game.test-helper.ts';
import { scoringView } from './scoring-view.ts';
import type { TrackerController } from './tracker-controller.ts';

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

describe("this scorer's own changes", () => {
  // Fix 2 of 2.279: Mark not started (and Reopen, Take back End game, a players' change)
  // redraws the court as much as a tap does; none of them is "moved by itself".
  it('counts Mark not started as own while it is handed over, and the game it answers with', async () => {
    let answer: (() => void) | null = null;
    const cleared = { cleared: true };
    let game: unknown = { cleared: false };
    const base = {
      status: () => ({ game }),
      markNotStarted: () =>
        new Promise((resolve) => {
          answer = () => {
            game = cleared;
            resolve({ ok: true });
          };
        }),
      dismissNotApplied: () => Promise.resolve(),
    } as unknown as TrackerController;
    const own = { waiting: 0, game: null as unknown };
    const controller = markingOwnChanges(base, own);
    const asked = controller.markNotStarted();
    expect(own.waiting).toBe(1);
    answer!();
    await asked;
    expect(own).toEqual({ waiting: 0, game: cleared });
    // A refusal the device takes back is not the scorer's: it is not marked.
    await controller.dismissNotApplied();
    expect(own).toEqual({ waiting: 0, game: cleared });
  });

  // Fix C of 2.63 (the review's Low): "Enter again" on a kept substitution slides the
  // tiles; the scorer's next tap on the tile that moved must still be taken.
  it('counts Enter again as own while it is handed over, and the game it answers with', async () => {
    let answer: (() => void) | null = null;
    const entered = { entered: true };
    let game: unknown = { entered: false };
    const asked: string[] = [];
    const base = {
      status: () => ({ game }),
      enterAgain: (commandId: string) =>
        new Promise((resolve) => {
          asked.push(commandId);
          answer = () => {
            game = entered;
            resolve({ ok: true });
          };
        }),
    } as unknown as TrackerController;
    const own = { waiting: 0, game: null as unknown };
    const again = markingOwnChanges(base, own).enterAgain('kept-1');
    expect(asked).toEqual(['kept-1']);
    expect(own.waiting).toBe(1);
    answer!();
    await expect(again).resolves.toEqual({ ok: true });
    expect(own).toEqual({ waiting: 0, game: entered });
  });
});
