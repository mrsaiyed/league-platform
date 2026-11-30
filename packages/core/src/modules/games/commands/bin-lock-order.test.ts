// T-780 (step 2.230): a game called off is put back only after its teams and court are held
// shared: whether one of them is in the bin is read after the hold.
import { describe, expect, it } from 'vitest';
import { aroundTheLock } from '../../../command/testing/around-the-lock.test-helper.ts';
import { recordingTransaction, testDeps } from '../../../command/testing/memory-transaction.ts';
import { game, gameUuid, memoryGames, ownerId } from '../memory-games.test-helper.ts';
import { putGameBack } from './put-game-back.ts';

describe('the game saves take their T-780 lock before they read (T-780)', () => {
  it("a game put back: its teams and court are held before the bin's rule is read", async () => {
    const { deps, as } = memoryGames({ games: [game(1, { status: 'cancelled' })] });
    const calls: string[] = [];
    const recorded = testDeps(recordingTransaction(deps.transaction, calls));
    const input = { gameId: gameUuid(1), version: 1, reason: 'cancelledByMistake' };
    expect(await putGameBack(as(ownerId), input, recorded)).toMatchObject({ ok: true });
    const { before, after } = aroundTheLock(calls, 'games.lockPartsShared');
    expect(before).not.toContain('games.partInBin');
    expect(after).toContain('games.partInBin');
    expect(after.indexOf('games.partInBin')).toBeLessThan(after.indexOf('games.setResult'));
  });
});
