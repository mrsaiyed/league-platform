import { describe, expect, it } from 'vitest';
import {
  memoryTeams,
  otherSeasonId,
  ownerId,
  programAdminGrant,
  programAdminId,
  schedulerGrant,
  schedulerId,
  seasonId,
  team,
  teamUuid,
} from '../memory-teams.test-helper.ts';
import { getTeam } from './get-team.ts';

describe('getTeam (step 2.293)', () => {
  const teams = [team(1), team(2, { seasonId: otherSeasonId }), team(3, { binned: true })];
  const grants = [schedulerGrant, programAdminGrant];

  it('gives the owner a team of either program, with its own season', async () => {
    const { deps, as } = memoryTeams({ teams, grants });
    expect(await getTeam(as(ownerId), { teamId: teamUuid(1) }, deps)).toMatchObject({
      ok: true,
      value: { id: teamUuid(1), seasonId },
    });
    expect(await getTeam(as(ownerId), { teamId: teamUuid(2) }, deps)).toMatchObject({
      ok: true,
      value: { id: teamUuid(2), seasonId: otherSeasonId },
    });
    // A team in the bin is answered, marked, so its page can offer it back.
    expect(await getTeam(as(ownerId), { teamId: teamUuid(3) }, deps)).toMatchObject({
      ok: true,
      value: { binned: true },
    });
  });

  it("refuses an admin limited to one program the other program's team", async () => {
    const { deps, as } = memoryTeams({ teams, grants });
    // p1 is the program admin's: its team is given.
    expect(await getTeam(as(programAdminId), { teamId: teamUuid(1) }, deps)).toMatchObject({
      ok: true,
      value: { id: teamUuid(1) },
    });
    // p2's is refused, and nothing of it is said.
    const refused = await getTeam(as(programAdminId), { teamId: teamUuid(2) }, deps);
    expect(refused).toEqual({ ok: false, error: { code: 'not-allowed' } });
  });

  it('refuses a scheduler, and someone signed out', async () => {
    const { deps, as } = memoryTeams({ teams, grants });
    expect(await getTeam(as(schedulerId), { teamId: teamUuid(1) }, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(await getTeam(as(null), { teamId: teamUuid(1) }, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
  });

  it('says a team that is not there is not found, to the owner only', async () => {
    const { deps, as } = memoryTeams({ teams, grants });
    const missing = teamUuid(99);
    expect(await getTeam(as(ownerId), { teamId: missing }, deps)).toMatchObject({
      ok: false,
      error: { code: 'team-not-found' },
    });
    expect(await getTeam(as(programAdminId), { teamId: missing }, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
  });
});
