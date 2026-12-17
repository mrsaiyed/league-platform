// Step 2.357: a season's divisions checked for long trips, on the made-up association of the
// design (divisions-by-place §9): its 24 schools at their invented points, seeded here by
// hand (never from the demo seed), in their four districts as today.
import { aboutMiles } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { PlacePoint, TravelEstimator } from '../../scheduling/index.ts';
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
import { checkDivisions } from './check-divisions.ts';

/** The design's table: name, today's district, miles east and north of the centre. */
const schools: readonly (readonly [string, number, number, number])[] = [
  ['Nettlewyn Charter', 1, 1, 2],
  ['Amberwick Collegiate', 1, -2, 1],
  ['Sablewynd Prep', 1, -3, 14],
  ['Kestrelmark STEM', 1, 5, 18],
  ['Dunmorrow Academy', 1, 2, 5],
  ['Willowquill Prep', 1, -2, -30],
  ['Glimmerstone Academy', 2, -7, 21],
  ['Hazelmoor Collegiate', 2, 3, -1],
  ['Pebblewick Charter', 2, -4, -1],
  ['Junipine STEM', 2, 4, 3],
  ['Umberfell Prep', 2, -16, -5],
  ['Briarquill Academy', 2, 16, 4],
  ['Marrowbrook Prep', 3, 9, 24],
  ['Cobaltine Academy', 3, -1, -3],
  ['Yarrowmere Charter', 3, 22, -4],
  ['Fernquill Collegiate', 3, -22, 7],
  ['Tamblewick STEM', 3, 2, 30],
  ['Ironwhistle Academy', 3, 19, 11],
  ['Quarrymoor Charter', 4, 6, -17],
  ['Lindenquay Academy', 4, 0, -6],
  ['Elderfen Prep', 4, -5, -21],
  ['Vantmesa Collegiate', 4, 36, 8],
  ['Oakmistle Charter', 4, 10, -26],
  ['Rushfennel STEM', 4, -40, -2],
];

const four = (n: number) => Math.round(n * 10000) / 10000;
const districtId = (n: number) => `01900000-0000-7000-8000-0000000d01${String(n).padStart(2, '0')}`;
const schoolId = (n: number) => `01900000-0000-7000-8000-0000000e${String(n).padStart(4, '0')}`;

function rowOf(
  [name, district, east, north]: (typeof schools)[number],
  n: number,
  placed = true,
): TeamPlaceRow {
  const point = { lat: four(31.1 + north / 69.0), lon: four(-96.7 + east / 59.2) };
  return {
    teamId: schoolId(n),
    name,
    divisionId: districtId(district),
    homeVenue: null,
    own: placed ? { text: `${name.split(' ')[0]}, TX`, point } : null,
    club: null,
  };
}

/** Great-circle miles, the earth's radius taken as 3,958.8 miles (design §3). */
function straightLine(from: PlacePoint, to: PlacePoint): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(to.lat - from.lat) / 2) ** 2 +
    Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(rad(to.lon - from.lon) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(a));
}
const travel: TravelEstimator = {
  estimate: (pairs) =>
    pairs.map(({ from, to }) => ({
      miles: straightLine(from, to),
      minutes: null,
      kind: 'straight-line',
    })),
};

function world(rows: readonly TeamPlaceRow[], longTrip?: number) {
  const settings =
    longTrip === undefined
      ? {}
      : {
          'travel.longTripMiles': [
            { level: 'league' as const, document: { version: 1, value: longTrip } },
          ],
        };
  const { deps, as } = memoryTeams({ grants: [schedulerGrant, programAdminGrant], settings });
  const transaction: typeof deps.transaction = (context, work) =>
    deps.transaction(context, (tx) =>
      work({
        ...tx,
        travel,
        teamPlaces: {
          ...tx.teamPlaces,
          list: async (where) => ('seasonId' in where && where.seasonId === seasonId ? rows : []),
        },
      }),
    );
  return { deps: { ...deps, transaction }, as };
}

const association = schools.map((s, i) => rowOf(s, i + 1));

async function checked(rows: readonly TeamPlaceRow[], longTrip?: number) {
  const { deps, as } = world(rows, longTrip);
  const result = await checkDivisions(as(ownerId), { seasonId }, deps);
  if (!result.ok) throw new Error('refused');
  return result.value;
}

describe('teams.check_divisions (step 2.357)', () => {
  it('says District 4 has 9 trips past 30 miles, the longest Vantmesa to Rushfennel, about 75', async () => {
    const value = await checked(association);
    expect(value.longTripMiles).toBe(30);
    const four = value.divisions.find((d) => d.divisionId === districtId(4));
    expect(four?.longTrips).toBe(9);
    expect([four?.longest?.fromName, four?.longest?.toName].sort()).toEqual([
      'Rushfennel STEM',
      'Vantmesa Collegiate',
    ]);
    expect(aboutMiles(four?.longest?.miles ?? 0)).toBe('about 75 miles');
    expect(four?.teams).toHaveLength(6);
  });

  it("gives each district's longest trip (about 50, 35, 45 and 75 miles) and its usual trip", async () => {
    const value = await checked(association);
    const longest = [1, 2, 3, 4].map((n) =>
      aboutMiles(value.divisions.find((d) => d.divisionId === districtId(n))?.longest?.miles ?? 0),
    );
    expect(longest).toEqual([
      'about 50 miles',
      'about 35 miles',
      'about 45 miles',
      'about 75 miles',
    ]);
    for (const division of value.divisions) {
      expect(division.usualMiles).toBeGreaterThan(0);
      expect(division.usualMiles).toBeLessThan(division.longest?.miles ?? 0);
    }
  });

  it("compares with the league's own long-trip figure, exact", async () => {
    const value = await checked(association, 80);
    expect(value.longTripMiles).toBe(80);
    expect(value.divisions.find((d) => d.divisionId === districtId(4))?.longTrips).toBe(0);
  });

  it('says nothing of miles with fewer than two placed teams, and names the teams with no place', async () => {
    const rows = schools
      .map((s, i) => [s, i + 1] as const)
      .filter(([s]) => s[1] === 1)
      .map(([s, n]) => rowOf(s, n, n === 1));
    const [one] = (await checked(rows)).divisions;
    expect(one?.longest).toBeNull();
    expect(one?.usualMiles).toBeNull();
    expect(one?.longTrips).toBe(0);
    expect(one?.teams.filter((t) => t.point === null).map((t) => t.name)).toEqual([
      'Amberwick Collegiate',
      'Sablewynd Prep',
      'Kestrelmark STEM',
      'Dunmorrow Academy',
      'Willowquill Prep',
    ]);
  });

  it('puts the teams in no division last', async () => {
    const loose = { ...rowOf(schools[0] ?? ['x', 1, 0, 0], 99), divisionId: null };
    const value = await checked([loose, ...association]);
    expect(value.divisions.map((d) => d.divisionId)).toEqual([
      districtId(1),
      districtId(2),
      districtId(3),
      districtId(4),
      null,
    ]);
  });

  it('is staff only: refused to a scheduler and to an admin of another program', async () => {
    const { deps, as } = world(association);
    // Written by hand: the scheduler does not manage divisions (P4 §4).
    expect(await checkDivisions(as(schedulerId), { seasonId }, deps)).toMatchObject({ ok: false });
    expect(
      await checkDivisions(as(programAdminId), { seasonId: otherSeasonId }, deps),
    ).toMatchObject({
      ok: false,
    });
    expect(await checkDivisions(as(programAdminId), { seasonId }, deps)).toMatchObject({
      ok: true,
    });
  });
});
