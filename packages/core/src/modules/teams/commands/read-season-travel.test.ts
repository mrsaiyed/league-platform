// Step 2.360 (T-1146): what the schedule maker's travel reads of a season: each team's point in
// the order of S-404 and S-415, its home gym, and the league's long-trip figure and nights.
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
} from '../memory-teams.test-helper.ts';
import type { TeamPlaceRow } from '../team-place.ts';
import { readSeasonTravel } from './read-season-travel.ts';

const gym = '01900000-0000-7000-8000-00000000f0a1';
const binnedGym = '01900000-0000-7000-8000-00000000f0a2';
const at = (lat: number, lon: number) => ({ lat, lon });

const rows: readonly TeamPlaceRow[] = [
  {
    teamId: 'gym-team',
    name: 'At its gym',
    divisionId: null,
    homeVenue: { id: gym, name: 'Gym', binned: false, point: at(31.0275, -96.9703) },
    own: { text: 'Amberwick, TX', point: at(31.1145, -96.7338) },
    noPlace: false,
    club: null,
  },
  {
    teamId: 'club-team',
    name: 'At its school',
    divisionId: null,
    homeVenue: { id: binnedGym, name: 'Old gym', binned: true, point: at(30, -96) },
    own: null,
    noPlace: false,
    club: {
      id: 'c1',
      name: 'School',
      binned: false,
      place: { text: 'Rushfennel, TX', point: at(31.071, -97.3757) },
    },
  },
  {
    teamId: 'no-place',
    name: 'Nowhere',
    divisionId: null,
    homeVenue: null,
    own: null,
    noPlace: false,
    club: null,
  },
];

function world(settings: Record<string, unknown> = {}) {
  const { deps, as } = memoryTeams({
    grants: [schedulerGrant, programAdminGrant],
    settings: settings as never,
  });
  const transaction: typeof deps.transaction = (context, work) =>
    deps.transaction(context, (tx) =>
      work({
        ...tx,
        teamPlaces: {
          ...tx.teamPlaces,
          list: async (where) =>
            'seasonId' in where ? (where.seasonId === seasonId ? rows : []) : [],
        },
      }),
    );
  return { deps: { ...deps, transaction }, as };
}

describe('teams.read_season_travel (step 2.360)', () => {
  it("gives each team's point and home gym, the long trip at 30 and no nights to start", async () => {
    const { deps, as } = world();
    const read = await readSeasonTravel(as(ownerId), { seasonId }, deps);
    expect(read.ok && read.value).toEqual({
      longTripMiles: 30,
      schoolNights: [],
      teams: [
        { teamId: 'gym-team', point: at(31.0275, -96.9703), homeVenueId: gym },
        // A home gym in the bin is no home: the school's place is the team's.
        { teamId: 'club-team', point: at(31.071, -97.3757), homeVenueId: null },
        { teamId: 'no-place', point: null, homeVenueId: null },
      ],
      // Its home gym, never one in the bin.
      venues: [{ venueId: gym, point: at(31.0275, -96.9703) }],
    });
  });

  it("gives the league's own figure and nights, in day order", async () => {
    const { deps, as } = world({
      'travel.longTripMiles': [{ level: 'league', document: { version: 1, value: 45 } }],
      'travel.schoolNights': [{ level: 'league', document: { version: 1, value: [4, 1, 2] } }],
    });
    const read = await readSeasonTravel(as(schedulerId), { seasonId }, deps);
    expect(read.ok && read.value.longTripMiles).toBe(45);
    expect(read.ok && read.value.schoolNights).toEqual([1, 2, 4]);
  });

  it('is refused to an admin of another program and to someone with no role', async () => {
    const { deps, as } = world();
    const other = await readSeasonTravel(as(programAdminId), { seasonId: otherSeasonId }, deps);
    expect(other.ok).toBe(false);
    expect(other.ok ? null : other.error.code).toBe('not-allowed');
    const nobody = await readSeasonTravel(
      as('01900000-0000-7000-8000-0000000000ff'),
      { seasonId },
      deps,
    );
    expect(nobody.ok ? null : nobody.error.code).toBe('not-allowed');
    const own = await readSeasonTravel(as(programAdminId), { seasonId }, deps);
    expect(own.ok).toBe(true);
  });
});
