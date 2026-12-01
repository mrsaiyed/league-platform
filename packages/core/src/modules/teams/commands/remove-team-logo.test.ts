import { describe, expect, it } from 'vitest';
import { madeUpPng, memoryLogos } from '../logo-png.test-helper.ts';
import {
  memoryTeams,
  ownerId,
  schedulerGrant,
  schedulerId,
  team,
  teamUuid,
} from '../memory-teams.test-helper.ts';
import { removeTeamLogo } from './remove-team-logo.ts';
import { setTeamLogo } from './set-team-logo.ts';

function setUp() {
  const teams = memoryTeams({ teams: [team(1), team(2)], grants: [schedulerGrant] });
  const logos = memoryLogos();
  const deps = { ...teams.deps, transaction: logos.withLogos(teams.deps.transaction) };
  return { ...teams, deps, kept: logos.kept };
}

describe('removeTeamLogo', () => {
  it("removes the team's logo only, and logs it once", async () => {
    const { db, deps, as, kept } = setUp();
    for (const teamId of [teamUuid(1), teamUuid(2)]) {
      await setTeamLogo(as(ownerId), { teamId, png: madeUpPng(8, 8) }, deps);
    }
    expect(await removeTeamLogo(as(ownerId), { teamId: teamUuid(1) }, deps)).toEqual({
      ok: true,
      value: { removed: true },
    });
    expect(await removeTeamLogo(as(ownerId), { teamId: teamUuid(1) }, deps)).toEqual({
      ok: true,
      value: { removed: false },
    });
    expect(kept.map((l) => l.teamId)).toEqual([teamUuid(2)]);
    expect(db.state.activity.map((a) => a.action)).toEqual([
      'teams.set_logo',
      'teams.set_logo',
      'teams.remove_logo',
    ]);
  });

  it('refuses a missing team, someone who may not change teams and an archived season', async () => {
    const { db, deps, as } = setUp();
    expect(await removeTeamLogo(as(ownerId), { teamId: teamUuid(9) }, deps)).toMatchObject({
      error: { code: 'team-not-found' },
    });
    expect(await removeTeamLogo(as(schedulerId), { teamId: teamUuid(1) }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    db.state.seasons = db.state.seasons.map((s) => ({ ...s, status: 'completed' as const }));
    expect(await removeTeamLogo(as(ownerId), { teamId: teamUuid(1) }, deps)).toMatchObject({
      error: { code: 'season-archived' },
    });
  });
});
