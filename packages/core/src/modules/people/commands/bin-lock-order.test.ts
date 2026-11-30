// T-780 (step 2.230): a person goes to the bin only after their row is held (and after
// the league row, the one order everywhere): what names them is read after the hold.
import { describe, expect, it } from 'vitest';
import { aroundTheLock } from '../../../command/testing/around-the-lock.test-helper.ts';
import { recordingTransaction, testDeps } from '../../../command/testing/memory-transaction.ts';
import { memoryPeople, ownerId, person, personUuid } from '../memory-people.test-helper.ts';
import { removePerson } from './remove-person.ts';

describe('the people saves take their T-780 lock before they read (T-780)', () => {
  it('a person to the bin: the league row, then the person, then what names them', async () => {
    const { deps, as } = memoryPeople({ people: [person(1)] });
    const calls: string[] = [];
    const recorded = testDeps(recordingTransaction(deps.transaction, calls));
    expect(await removePerson(as(ownerId), { personId: personUuid(1) }, recorded)).toMatchObject({
      ok: true,
    });
    const { before, after } = aroundTheLock(calls, 'people.lockToBin');
    expect(before).toContain('people.lockLeague');
    expect(before).not.toContain('people.isOnRoster');
    expect(after).toEqual(expect.arrayContaining(['people.find', 'people.isOnRoster']));
    expect(after.indexOf('people.isOnRoster')).toBeLessThan(after.indexOf('people.setBinned'));
  });
});
