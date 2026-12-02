import { describe, expect, it } from 'vitest';
import {
  memoryTeams,
  otherSeasonId,
  ownerId,
  programAdminGrant,
  programAdminId,
  seasonId,
  schedulerGrant,
  schedulerId,
  team,
  teamUuid,
} from '../memory-teams.test-helper.ts';
import { setTeamRosterVisibility } from './set-team-roster-visibility.ts';

const id = teamUuid(1);
const staffOnly = { teamId: id, version: 1, rosterVisibility: 'staff' };
const earlierSeasonId = '01900000-0000-7000-8000-0000000000c0';

// One lineage over three seasons: last (2025), this (2026) and next (2027, being set up).
function threeSeasons(nextProgram: string) {
  return {
    seasons: [
      { id: earlierSeasonId, programId: 'p1', startsOn: '2025-09-01', status: 'completed' },
      { id: seasonId, programId: 'p1', startsOn: '2026-09-01', status: 'active' },
      { id: otherSeasonId, programId: nextProgram, startsOn: '2027-09-01', status: 'draft' },
    ],
    teams: [
      team(2, { seasonId: earlierSeasonId, lineageId: 'falcons' }),
      team(1, { lineageId: 'falcons' }),
      team(3, { seasonId: otherSeasonId, lineageId: 'falcons' }),
    ],
  };
}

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

  it('saves one value on every team of the lineage, earlier, later and binned (fix 5)', async () => {
    const world = threeSeasons('p1');
    // Next season's team is in the bin (removed by mistake): it takes the value too, so
    // bringing it back cannot bring a "shown" row back (look 3, Medium 1).
    world.teams[2] = { ...world.teams[2]!, binned: true };
    const { db, deps, as } = memoryTeams(world);
    const visibility = () => db.state.teams.map((t) => [t.id, t.rosterVisibility, t.version]);
    expect(await setTeamRosterVisibility(as(ownerId), staffOnly, deps)).toEqual({
      ok: true,
      value: { version: 2 },
    });
    expect(visibility()).toEqual([
      [teamUuid(2), 'staff', 2],
      [teamUuid(1), 'staff', 2],
      [teamUuid(3), 'staff', 2],
    ]);
    expect(db.state.activity.map((a) => a.targetId)).toEqual([
      teamUuid(1),
      teamUuid(2),
      teamUuid(3),
    ]);
    // Already so on this team: a team of the lineage that drifted still takes the choice.
    db.state.teams[0] = { ...db.state.teams[0]!, rosterVisibility: 'shown' };
    expect(await setTeamRosterVisibility(as(ownerId), { ...staffOnly, version: 2 }, deps)).toEqual({
      ok: true,
      value: { version: 2 },
    });
    expect(db.state.teams[0]?.rosterVisibility).toBe('staff');
    // Switching back to shown on any one team clears every season.
    expect(
      await setTeamRosterVisibility(
        as(ownerId),
        { teamId: teamUuid(2), version: 3, rosterVisibility: 'shown' },
        deps,
      ),
    ).toMatchObject({ ok: true });
    expect(visibility().map(([, v]) => v)).toEqual(['shown', 'shown', 'shown']);
  });

  it('refuses the whole change when a team of the lineage is outside what the admin may change', async () => {
    const { db, deps, as } = memoryTeams({ ...threeSeasons('p2'), grants: [programAdminGrant] });
    expect(await setTeamRosterVisibility(as(programAdminId), staffOnly, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    expect(db.state.teams.map((t) => t.rosterVisibility)).toEqual(['shown', 'shown', 'shown']);
    expect(db.state.activity).toEqual([]);
  });
});
