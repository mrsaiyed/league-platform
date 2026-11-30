// T-780 (step 2.230): the team saves hold their T-780 row before the read their check rests
// on. A remove holds the team before it reads its games; a roster place holds the person
// (whose hold answers whether they are still out of the bin) before it writes; a team put
// in a division holds the division before it reads it.
import { describe, expect, it } from 'vitest';
import { aroundTheLock } from '../../../command/testing/around-the-lock.test-helper.ts';
import { recordingTransaction, testDeps } from '../../../command/testing/memory-transaction.ts';
import {
  divisionId,
  entry,
  entryUuid,
  memoryTeams,
  ownerId,
  person,
  personUuid,
  seasonId,
  team,
  teamUuid,
} from '../memory-teams.test-helper.ts';
import { addToRoster } from './add-to-roster.ts';
import { createTeam } from './create-team.ts';
import { putBackOnRoster } from './put-back-on-roster.ts';
import { removeTeam } from './remove-team.ts';
import { updateTeam } from './update-team.ts';

/** A teams world whose store calls are written down in order. */
function recorded(state: Parameters<typeof memoryTeams>[0] = {}) {
  const { deps, as } = memoryTeams(state);
  const calls: string[] = [];
  return { deps: testDeps(recordingTransaction(deps.transaction, calls)), as, calls };
}

describe('the team saves take their T-780 lock before they read (T-780)', () => {
  it('a team to the bin: the team is held before it and its games are read', async () => {
    const { deps, as, calls } = recorded({ teams: [team(1)] });
    expect(await removeTeam(as(ownerId), { teamId: teamUuid(1) }, deps)).toMatchObject({
      ok: true,
    });
    const { before, after } = aroundTheLock(calls, 'teams.lockToBin');
    expect(before).not.toContain('teams.games');
    expect(after).toEqual(expect.arrayContaining(['teams.find', 'teams.games']));
  });

  it('a roster place: the person is held before the place is written', async () => {
    const { deps, as, calls } = recorded({ teams: [team(1)], people: [person(1)] });
    const input = { teamId: teamUuid(1), personId: personUuid(1) };
    expect(await addToRoster(as(ownerId), input, deps)).toMatchObject({ ok: true });
    const { before, after } = aroundTheLock(calls, 'teams.lockPersonShared');
    expect(before).not.toContain('teams.addRosterEntry');
    expect(after).toContain('teams.addRosterEntry');
  });

  it('a place put back: the person is held before the place is written', async () => {
    const { deps, as, calls } = recorded({
      teams: [team(1)],
      people: [person(1)],
      roster: [entry(1, { leftOn: '2026-11-01' })],
    });
    const input = { teamId: teamUuid(1), rosterEntryId: entryUuid(1), version: 1 };
    expect(await putBackOnRoster(as(ownerId), input, deps)).toMatchObject({ ok: true });
    const { before, after } = aroundTheLock(calls, 'teams.lockPersonShared');
    expect(before).not.toContain('teams.updateRosterEntry');
    expect(after).toContain('teams.updateRosterEntry');
  });

  it('a team made in a division: the division is held before it is read', async () => {
    const { deps, as, calls } = recorded();
    const input = { seasonId, name: 'Hawks', shortName: 'hawks', divisionId };
    expect(await createTeam(as(ownerId), input, deps)).toMatchObject({ ok: true });
    const { before, after } = aroundTheLock(calls, 'teams.lockDivisionShared');
    expect(before).not.toContain('teams.findDivision');
    expect(after).toContain('teams.findDivision');
  });

  it('a team moved to a division: the division is held before it is read', async () => {
    const { deps, as, calls } = recorded({ teams: [team(1)] });
    const input = { teamId: teamUuid(1), version: 1, divisionId };
    expect(await updateTeam(as(ownerId), input, deps)).toMatchObject({ ok: true });
    const { before, after } = aroundTheLock(calls, 'teams.lockDivisionShared');
    expect(before).not.toContain('teams.findDivision');
    expect(after).toContain('teams.findDivision');
  });
});
