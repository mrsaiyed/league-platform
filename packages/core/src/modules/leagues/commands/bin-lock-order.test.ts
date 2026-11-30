// T-780 (step 2.230): a save that bins a division holds its row before it reads what names
// it, and a save that puts a division under another holds that parent before it reads
// whether it is in the bin. The stores here write down their calls in order: before the
// lock, the divisions store is asked nothing but what the permission check itself reads.
import { describe, expect, it } from 'vitest';
import { recordingTransaction, testDeps } from '../../../command/testing/memory-transaction.ts';
import { division, divisionId, seasons } from '../division-test-data.test-helper.ts';
import { memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { aroundTheLock } from '../../../command/testing/around-the-lock.test-helper.ts';
import { memoryBin, teamId } from '../memory-bin.test-helper.ts';
import { createDivision } from './create-division.ts';
import { removeDivision } from './remove-division.ts';
import { restoreDivision } from './restore-division.ts';
import { restoreGame } from './restore-game.ts';
import { restoreTeam } from './restore-team.ts';

const binnedAt = '2026-01-01T00:00:00.000Z';

/** The calls made of the divisions store, from the first up to and with its one lock. */
function upToTheLock(calls: readonly string[], lock: string): string[] {
  const own = calls.filter((call) => call.startsWith('divisions.'));
  expect(
    own.filter((call) => call === lock),
    own.join(', '),
  ).toHaveLength(1);
  return own.slice(0, own.indexOf(lock) + 1);
}

const seasonId = seasons[0]!.id;

describe('the division saves take their T-780 lock before they read (T-780)', () => {
  it('a division to the bin: its row is held before it or what is under it is read', async () => {
    const m = memoryLeagues({ seasons, divisions: [division(1)] });
    const calls: string[] = [];
    const deps = testDeps(recordingTransaction(m.transaction, calls));
    const result = await removeDivision(m.as(ownerId), { divisionId: divisionId(1) }, deps);
    expect(result).toMatchObject({ ok: true });
    // The permission check finds the division twice (its scope); then the save holds the row.
    expect(upToTheLock(calls, 'divisions.lockToBin')).toEqual([
      'divisions.find',
      'divisions.find',
      'divisions.lockToBin',
    ]);
  });

  it('a sub-division made: the parent is held before anything is read', async () => {
    const m = memoryLeagues({ seasons, divisions: [division(1)] });
    const calls: string[] = [];
    const deps = testDeps(recordingTransaction(m.transaction, calls));
    const input = { seasonId, parentDivisionId: divisionId(1), name: 'Under' };
    expect(await createDivision(m.as(ownerId), input, deps)).toMatchObject({ ok: true });
    expect(upToTheLock(calls, 'divisions.lockShared')).toEqual(['divisions.lockShared']);
    expect(calls.indexOf('divisions.lockShared')).toBeLessThan(calls.indexOf('divisions.find'));
  });

  it('a division at the top made: no parent, no lock', async () => {
    const m = memoryLeagues({ seasons, divisions: [] });
    const calls: string[] = [];
    const deps = testDeps(recordingTransaction(m.transaction, calls));
    const input = { seasonId, name: 'Top' };
    expect(await createDivision(m.as(ownerId), input, deps)).toMatchObject({ ok: true });
    expect(calls).not.toContain('divisions.lockShared');
  });

  it('a sub-division back from the bin: the parent is held before it is read', async () => {
    const m = memoryLeagues({
      seasons,
      divisions: [division(1), division(2, { parentDivisionId: divisionId(1), binned: true })],
    });
    const calls: string[] = [];
    const deps = testDeps(recordingTransaction(m.transaction, calls));
    const result = await restoreDivision(m.as(ownerId), { divisionId: divisionId(2) }, deps);
    expect(result).toMatchObject({ ok: true });
    // The permission check (twice) and the save find the division itself; then the parent
    // is held before it is read.
    expect(upToTheLock(calls, 'divisions.lockShared')).toEqual([
      'divisions.find',
      'divisions.find',
      'divisions.find',
      'divisions.lockShared',
    ]);
    expect(calls.lastIndexOf('divisions.find')).toBeGreaterThan(
      calls.indexOf('divisions.lockShared'),
    );
  });
});

describe('what comes back from the bin holds what it names before it reads it (T-780)', () => {
  it('a team back: its division is held before it is read again', async () => {
    const { deps, as } = memoryBin({
      things: [{ id: teamId(1), kind: 'team', name: 'Hawks', binnedAt }],
    });
    const calls: string[] = [];
    const recorded = testDeps(recordingTransaction(deps.transaction, calls));
    expect(await restoreTeam(as(ownerId), { teamId: teamId(1) }, recorded)).toMatchObject({
      ok: true,
    });
    const { after } = aroundTheLock(calls, 'bin.lockTeamDivisionShared');
    expect(after).toContain('bin.findTeam');
    expect(after.indexOf('bin.findTeam')).toBeLessThan(after.indexOf('bin.restoreTeam'));
  });

  it("a game back: its teams and court are held before the bin's rule is read again", async () => {
    const { deps, as } = memoryBin({
      things: [{ id: teamId(7), kind: 'game', name: 'A v B', binnedAt, status: 'scheduled' }],
    });
    const calls: string[] = [];
    const recorded = testDeps(recordingTransaction(deps.transaction, calls));
    expect(await restoreGame(as(ownerId), { gameId: teamId(7) }, recorded)).toMatchObject({
      ok: true,
    });
    const { after } = aroundTheLock(calls, 'bin.lockGamePartsShared');
    expect(after).toContain('bin.findGame');
    expect(after.indexOf('bin.findGame')).toBeLessThan(after.indexOf('bin.restoreGame'));
  });
});
