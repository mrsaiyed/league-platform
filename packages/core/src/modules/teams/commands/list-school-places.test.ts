import { describe, expect, it } from 'vitest';
import { club, clubUuid, withPlaces } from '../memory-places.test-helper.ts';
import {
  memoryTeams,
  ownerId,
  schedulerGrant,
  seasonId,
  team,
  teamUuid,
} from '../memory-teams.test-helper.ts';
import type { TeamPlaceRow } from '../team-place.ts';
import { listSchoolPlaces } from './list-school-places.ts';

const place = { text: 'Testville, ZZ', point: { lat: 3, lon: 4 } };

// Team 1 and team 3 (set to No place yet) are in school 1, team 2 in the binned school 2, team 4 in none.
const rows: TeamPlaceRow[] = [
  {
    teamId: teamUuid(3),
    name: 'Zebras',
    divisionId: null,
    homeVenue: null,
    own: null,
    // "No place yet" chosen in a school (step 2.364, S-450): named, not given the school's.
    noPlace: true,
    club: { id: clubUuid(1), name: 'School 1', binned: false, place },
  },
  {
    teamId: teamUuid(1),
    name: 'Ants',
    divisionId: null,
    homeVenue: null,
    own: null,
    noPlace: false,
    club: { id: clubUuid(1), name: 'School 1', binned: false, place },
  },
  {
    teamId: teamUuid(2),
    name: 'Bears',
    divisionId: null,
    homeVenue: null,
    own: null,
    noPlace: false,
    club: { id: clubUuid(2), name: 'School 2', binned: true, place: null },
  },
  {
    teamId: teamUuid(4),
    name: 'Cats',
    divisionId: null,
    homeVenue: null,
    own: place,
    noPlace: false,
    club: null,
  },
];

function setUp() {
  const memory = memoryTeams({
    grants: [schedulerGrant],
    teams: [team(1), team(2), team(3), team(4)],
  });
  const { deps } = withPlaces(memory.deps, {
    clubs: [club(1, { place }), club(2, { binned: true })],
  });
  const transaction: typeof deps.transaction = (context, work) =>
    deps.transaction(context, (tx) =>
      work({ ...tx, teamPlaces: { ...tx.teamPlaces, list: async () => rows } }),
    );
  return { ...memory, deps: { ...deps, transaction } };
}

describe('teams.list_school_places: where the season’s schools are (step 2.354, S-416)', () => {
  it('lists each school once with its teams by name, and teams of no school or a binned one', async () => {
    const { deps, as } = setUp();
    const result = await listSchoolPlaces(as(ownerId), { seasonId }, deps);
    expect(result).toMatchObject({
      ok: true,
      value: {
        schools: [
          {
            clubId: clubUuid(1),
            name: 'School 1',
            place,
            teams: ['Ants', 'Zebras'],
            noPlace: ['Zebras'],
          },
        ],
        loneTeams: [
          { teamId: teamUuid(2), name: 'Bears', own: null, from: null },
          { teamId: teamUuid(4), name: 'Cats', own: place, from: 'team' },
        ],
      },
    });
  });

  it('refuses a season that does not exist, and someone who does not manage teams', async () => {
    const { deps, as } = setUp();
    expect(
      await listSchoolPlaces(
        as(ownerId),
        { seasonId: '01900000-0000-7000-8000-0000000000c9' },
        deps,
      ),
    ).toMatchObject({ ok: false });
    expect(await listSchoolPlaces(as(null), { seasonId }, deps)).toMatchObject({ ok: false });
  });
});
