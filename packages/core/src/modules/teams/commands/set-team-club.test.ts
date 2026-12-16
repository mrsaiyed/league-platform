import { describe, expect, it } from 'vitest';
import { club, clubUuid, withPlaces } from '../memory-places.test-helper.ts';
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
import { setTeamClub } from './set-team-club.ts';

function setUp() {
  const memory = memoryTeams({
    teams: [team(1), team(2, { binned: true })],
    grants: [schedulerGrant, programAdminGrant],
  });
  const { deps, places } = withPlaces(memory.deps, {
    clubs: [club(1), club(2, { binned: true })],
  });
  return { ...memory, deps, places };
}

const put = (clubId: string | null, teamId = teamUuid(1), version = 1) => ({
  teamId,
  version,
  clubId,
});

describe('teams.set_team_club: a team in a school (step 2.353, fix 1, S-428)', () => {
  it("is done by the season's program admin and the owner, and taken out with none", async () => {
    const { db, deps, as, places } = setUp();
    expect(await setTeamClub(as(programAdminId), put(clubUuid(1)), deps)).toEqual({
      ok: true,
      value: { version: 2 },
    });
    expect(await setTeamClub(as(ownerId), put(null), deps)).toMatchObject({ ok: true });
    expect(places.writes).toEqual([
      { setTeamClub: { teamId: teamUuid(1), clubId: clubUuid(1), version: 1 } },
      { setTeamClub: { teamId: teamUuid(1), clubId: null, version: 1 } },
    ]);
    expect(db.state.activity.map((a) => [a.action, a.details])).toEqual([
      ['teams.set_team_club', { inClub: true }],
      ['teams.set_team_club', { inClub: false }],
    ]);
  });

  it("refuses a school not found (another league's) or in the bin", async () => {
    const { deps, as, places } = setUp();
    for (const id of [clubUuid(7), clubUuid(2)]) {
      expect(await setTeamClub(as(ownerId), put(id), deps)).toEqual({
        ok: false,
        error: { code: 'club-not-found' },
      });
    }
    expect(places.writes).toEqual([]);
  });

  it("refuses a team not found (another league's) or in the bin, and an old version", async () => {
    const { deps, as, places } = setUp();
    for (const id of [teamUuid(7), teamUuid(2)]) {
      expect(await setTeamClub(as(ownerId), put(clubUuid(1), id), deps)).toEqual({
        ok: false,
        error: { code: 'team-not-found' },
      });
    }
    expect(await setTeamClub(as(ownerId), put(clubUuid(1), teamUuid(1), 4), deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(places.writes).toEqual([]);
  });

  it('is not for someone without teams permission', async () => {
    const { deps, as, places } = setUp();
    expect((await setTeamClub(as(schedulerId), put(clubUuid(1)), deps)).ok).toBe(false);
    expect(places.writes).toEqual([]);
  });

  it('is refused in an archived season (O-12)', async () => {
    const { db, deps, as, places } = setUp();
    db.state.seasons = db.state.seasons.map((s) => ({ ...s, status: 'completed' }));
    expect(await setTeamClub(as(ownerId), put(clubUuid(1)), deps)).toMatchObject({
      ok: false,
      error: { code: 'season-archived' },
    });
    expect(places.writes).toEqual([]);
  });
});
