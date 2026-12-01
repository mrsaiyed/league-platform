import { describe, expect, it } from 'vitest';
import { madeUpPng, madeUpSvg, memoryLogos } from '../logo-png.test-helper.ts';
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
import { setTeamLogo } from './set-team-logo.ts';

function setUp(state: Parameters<typeof memoryTeams>[0] = {}) {
  const teams = memoryTeams({ teams: [team(1)], ...state });
  const logos = memoryLogos();
  const deps = { ...teams.deps, transaction: logos.withLogos(teams.deps.transaction) };
  return { ...teams, deps, kept: logos.kept };
}

describe('setTeamLogo', () => {
  it('keeps the PNG beside the team, in place of the one before, and logs it', async () => {
    const { db, deps, as, kept } = setUp();
    const first = await setTeamLogo(
      as(ownerId),
      { teamId: teamUuid(1), png: madeUpPng(8, 8) },
      deps,
    );
    const second = await setTeamLogo(
      as(ownerId),
      { teamId: teamUuid(1), png: madeUpPng(256, 128) },
      deps,
    );
    expect(first).toMatchObject({ ok: true });
    expect(second).toMatchObject({ ok: true });
    expect(kept).toEqual([
      expect.objectContaining({ teamId: teamUuid(1), width: 256, height: 128 }),
    ]);
    expect(second.ok && first.ok && second.value.logoId !== first.value.logoId).toBe(true);
    expect(db.state.activity.map((a) => a.action)).toEqual(['teams.set_logo', 'teams.set_logo']);
  });

  it('refuses an SVG, a picture past 256 pixels and a file past 64 KB, keeping nothing', async () => {
    const { deps, as, kept } = setUp();
    const set = (png: Uint8Array) => setTeamLogo(as(ownerId), { teamId: teamUuid(1), png }, deps);
    expect(await set(madeUpSvg)).toEqual({ ok: false, error: { code: 'logo-not-png' } });
    expect(await set(madeUpPng(512, 512))).toEqual({
      ok: false,
      error: { code: 'logo-wrong-size' },
    });
    expect(await set(madeUpPng(10, 10, { body: 70000 }))).toEqual({
      ok: false,
      error: { code: 'logo-too-big' },
    });
    expect(kept).toEqual([]);
  });

  it('refuses a missing or binned team, a file sent as text and someone who may not change teams', async () => {
    const { deps, as } = setUp({
      teams: [team(1), team(2, { binned: true })],
      grants: [schedulerGrant],
    });
    const png = madeUpPng(8, 8);
    for (const teamId of [teamUuid(2), teamUuid(9)]) {
      expect(await setTeamLogo(as(ownerId), { teamId, png }, deps)).toMatchObject({
        error: { code: 'team-not-found' },
      });
    }
    expect(
      await setTeamLogo(as(ownerId), { teamId: teamUuid(1), png: 'iVBORw0KGgo=' }, deps),
    ).toMatchObject({ error: { code: 'invalid-input' } });
    expect(await setTeamLogo(as(schedulerId), { teamId: teamUuid(1), png }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
  });

  it("lets an admin of the team's program set it", async () => {
    const { deps, as } = setUp({ grants: [programAdminGrant] });
    expect(
      await setTeamLogo(as(programAdminId), { teamId: teamUuid(1), png: madeUpPng(8, 8) }, deps),
    ).toMatchObject({ ok: true });
  });

  it('is refused in an archived season (O-12)', async () => {
    const { db, deps, as, kept } = setUp();
    db.state.seasons = db.state.seasons.map((s) => ({ ...s, status: 'completed' as const }));
    expect(
      await setTeamLogo(as(ownerId), { teamId: teamUuid(1), png: madeUpPng(8, 8) }, deps),
    ).toMatchObject({ error: { code: 'season-archived' } });
    expect(kept).toEqual([]);
  });
});
