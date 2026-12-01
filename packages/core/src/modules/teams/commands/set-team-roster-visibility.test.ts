import { describe, expect, it } from 'vitest';
import {
  memoryTeams,
  ownerId,
  programAdminGrant,
  programAdminId,
  schedulerGrant,
  schedulerId,
  team,
  teamUuid,
} from '../memory-teams.test-helper.ts';
import { setTeamRosterVisibility } from './set-team-roster-visibility.ts';

const id = teamUuid(1);
const staffOnly = { teamId: id, version: 1, rosterVisibility: 'staff' };

describe('setTeamRosterVisibility (S-259)', () => {
  it('starts every team at shown, keeps a roster to staff only and logs it', async () => {
    const { db, deps, as } = memoryTeams({ teams: [team(1), team(2)] });
    expect(db.state.teams[0]?.rosterVisibility).toBe('shown');
    expect(await setTeamRosterVisibility(as(ownerId), staffOnly, deps)).toEqual({
      ok: true,
      value: { version: 2 },
    });
    expect(db.state.teams[0]?.rosterVisibility).toBe('staff');
    // Team by team: the other team is untouched.
    expect(db.state.teams[1]?.rosterVisibility).toBe('shown');
    expect(db.state.activity[0]).toMatchObject({
      action: 'teams.set_roster_visibility',
      details: { rosterVisibility: 'staff' },
    });
    expect(
      await setTeamRosterVisibility(
        as(ownerId),
        { ...staffOnly, version: 2, rosterVisibility: 'shown' },
        deps,
      ),
    ).toEqual({ ok: true, value: { version: 3 } });
    expect(db.state.teams[0]?.rosterVisibility).toBe('shown');
  });

  it('changes nothing when it is already so', async () => {
    const { db, deps, as } = memoryTeams({ teams: [team(1)] });
    expect(
      await setTeamRosterVisibility(as(ownerId), { ...staffOnly, rosterVisibility: 'shown' }, deps),
    ).toEqual({ ok: true, value: { version: 1 } });
    expect(db.state.activity).toEqual([]);
  });

  it('lets an admin of the whole league set it', async () => {
    const grant = { ...programAdminGrant, scope: { type: 'league' as const } };
    const { db, deps, as } = memoryTeams({ teams: [team(1)], grants: [grant] });
    expect(await setTeamRosterVisibility(as(programAdminId), staffOnly, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.teams[0]?.rosterVisibility).toBe('staff');
  });

  it('refuses an admin limited to one program and a scheduler, and changes nothing', async () => {
    const { db, deps, as } = memoryTeams({
      teams: [team(1)],
      grants: [programAdminGrant, schedulerGrant],
    });
    for (const who of [programAdminId, schedulerId]) {
      expect(await setTeamRosterVisibility(as(who), staffOnly, deps), who).toMatchObject({
        error: { code: 'not-allowed' },
      });
    }
    expect(db.state.teams[0]?.rosterVisibility).toBe('shown');
    expect(db.state.activity).toEqual([]);
  });

  it('refuses a value it does not know, an old version and a missing or binned team', async () => {
    const { deps, as } = memoryTeams({ teams: [team(1), team(2, { binned: true })] });
    for (const rosterVisibility of ['hidden', 'Staff', '']) {
      expect(
        await setTeamRosterVisibility(as(ownerId), { ...staffOnly, rosterVisibility }, deps),
      ).toMatchObject({ error: { code: 'invalid-input' } });
    }
    expect(
      await setTeamRosterVisibility(as(ownerId), { ...staffOnly, version: 3 }, deps),
    ).toMatchObject({ error: { code: 'changed-since-read' } });
    for (const teamId of [teamUuid(9), teamUuid(2)]) {
      expect(
        await setTeamRosterVisibility(as(ownerId), { ...staffOnly, teamId }, deps),
      ).toMatchObject({ error: { code: 'team-not-found' } });
    }
  });
});
