import { describe, expect, it } from 'vitest';
import { venueUuid, withPlaces } from '../memory-places.test-helper.ts';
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
import { setTeamPlace } from './set-team-place.ts';

function setUp() {
  const memory = memoryTeams({
    teams: [team(1), team(2, { binned: true })],
    grants: [schedulerGrant, programAdminGrant],
  });
  const { deps, places } = withPlaces(memory.deps, {
    venues: [
      { id: venueUuid(1), binned: false },
      { id: venueUuid(2), binned: true },
    ],
  });
  return { ...memory, deps, places };
}

const at = (
  placeText: string | null,
  homeVenueId: string | null = null,
  teamId = teamUuid(1),
  version = 1,
) => ({ teamId, version, homeVenueId, placeText });

describe('teams.set_team_place: where a team is (step 2.353; S-404, S-415)', () => {
  it('keeps a home venue and a typed place found once, and logs only their kinds', async () => {
    const { db, deps, as, places } = setUp();
    expect(await setTeamPlace(as(programAdminId), at(' 00501 ', venueUuid(1)), deps)).toEqual({
      ok: true,
      value: { version: 2 },
    });
    expect(await setTeamPlace(as(ownerId), at(null), deps)).toMatchObject({ ok: true });
    // "No place yet" (step 2.364, S-450): kept as a mark, and only with no venue or place.
    expect(await setTeamPlace(as(ownerId), { ...at(null), noPlace: true }, deps)).toMatchObject({
      ok: true,
    });
    expect(
      await setTeamPlace(as(ownerId), { ...at(null, venueUuid(1)), noPlace: true }, deps),
    ).toEqual({ ok: false, error: { code: 'invalid-input' } });
    expect(await setTeamPlace(as(ownerId), { ...at('00501'), noPlace: true }, deps)).toEqual({
      ok: false,
      error: { code: 'invalid-input' },
    });
    expect(places.writes).toEqual([
      {
        setTeamPlace: {
          teamId: teamUuid(1),
          change: {
            homeVenueId: venueUuid(1),
            own: { text: '00501', point: { lat: 1, lon: 2 } },
            noPlace: false,
          },
          version: 1,
        },
      },
      {
        setTeamPlace: {
          teamId: teamUuid(1),
          change: { homeVenueId: null, own: null, noPlace: false },
          version: 1,
        },
      },
      {
        setTeamPlace: {
          teamId: teamUuid(1),
          change: { homeVenueId: null, own: null, noPlace: true },
          version: 1,
        },
      },
    ]);
    expect(db.state.activity.map((a) => a.details)).toEqual([
      { homeVenue: true, typed: true, noPlace: false },
      { homeVenue: false, typed: false, noPlace: false },
      { homeVenue: false, typed: false, noPlace: true },
    ]);
  });

  it('refuses an unknown place, naming it, and an unclear town with its matches', async () => {
    const { deps, as, places } = setUp();
    expect(await setTeamPlace(as(ownerId), at('Nowhere, QQ'), deps)).toEqual({
      ok: false,
      error: { code: 'place-not-found', text: 'Nowhere, QQ' },
    });
    expect(await setTeamPlace(as(ownerId), at('Twinton'), deps)).toEqual({
      ok: false,
      error: {
        code: 'place-has-choices',
        text: 'Twinton',
        choices: ['Twinton, AA', 'Twinton, BB'],
      },
    });
    expect(places.writes).toEqual([]);
  });

  it("refuses a venue not found (another league's) or in the bin", async () => {
    const { deps, as, places } = setUp();
    for (const id of [venueUuid(7), venueUuid(2)]) {
      expect(await setTeamPlace(as(ownerId), at(null, id), deps)).toEqual({
        ok: false,
        error: { code: 'venue-not-found' },
      });
    }
    expect(places.writes).toEqual([]);
  });

  it("refuses a team not found (another league's) or in the bin, and an old version", async () => {
    const { deps, as, places } = setUp();
    for (const id of [teamUuid(7), teamUuid(2)]) {
      expect(await setTeamPlace(as(ownerId), at('00501', null, id), deps)).toEqual({
        ok: false,
        error: { code: 'team-not-found' },
      });
    }
    expect(await setTeamPlace(as(ownerId), at('00501', null, teamUuid(1), 3), deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(places.writes).toEqual([]);
  });

  it('is not for someone without teams permission', async () => {
    const { deps, as, places } = setUp();
    expect((await setTeamPlace(as(schedulerId), at('00501'), deps)).ok).toBe(false);
    expect(places.writes).toEqual([]);
  });

  it('is refused in an archived season (O-12)', async () => {
    const { db, deps, as, places } = setUp();
    db.state.seasons = db.state.seasons.map((s) => ({ ...s, status: 'completed' }));
    expect(await setTeamPlace(as(ownerId), at('00501'), deps)).toMatchObject({
      ok: false,
      error: { code: 'season-archived' },
    });
    expect(places.writes).toEqual([]);
  });
});
