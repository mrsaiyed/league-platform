// District 3 of the made-up association as the schedule maker's travel picture shows it
// (`docs/design/divisions-by-place.md` §8, picture 5): six schools, each with its own gym at
// its own point, playing each other once on Tuesdays and Fridays. Test data only; the points
// are the association's own (design §9).
import {
  schools,
  straightLineMiles,
} from '../../../command/testing/made-up-schools.test-helper.ts';
import type { TravelEstimator } from '../ports.ts';
import type { FairnessRules } from './pairing-types.ts';
import type { PlacementInput, PlacementTravel } from './placement-types.ts';

/** The schools of picture 5's District 3. */
export const districtThree = [
  'Amberwick Collegiate',
  'Cobaltine Academy',
  'Fernquill Collegiate',
  'Pebblewick Charter',
  'Rushfennel STEM',
  'Umberfell Prep',
] as const;

/** A school's gym: a venue of its own, named as the picture names it. */
export const gymOf = (school: string): string => `${school} Gym`;

/** Straight-line miles for every pair asked, as the providers' estimator answers. */
export const straightLineEstimator: TravelEstimator = {
  estimate: (pairs) =>
    pairs.map((p) => ({
      miles: straightLineMiles(p.from, p.to),
      minutes: null,
      kind: 'straight-line',
    })),
};

const pointOf = (school: string): { lat: number; lon: number } => {
  const row = schools.find(([name]) => name === school);
  if (!row) throw new Error(`no school ${school}`);
  return { lat: row[2], lon: row[3] };
};

export const allRulesOn: FairnessRules = {
  noTeamTwiceInOneDay: true,
  spreadEarlyAndLateSlots: true,
  balanceHomeAndAway: true,
  avoidSameMatchupTwoWeeksRunning: true,
  keepGamesWithinDivision: true,
};

/** Travel for the district: each school at its gym, 30 miles a long trip, every switch on. */
export function districtTravel(over: Partial<PlacementTravel> = {}): PlacementTravel {
  return {
    teams: districtThree.map((school) => ({
      teamId: school,
      point: pointOf(school),
      homeVenueId: gymOf(school),
    })),
    venues: districtThree.map((school) => ({ venueId: gymOf(school), point: pointOf(school) })),
    longTripMiles: 30,
    shareLongTripsFairly: true,
    noLongTripsOnSchoolNights: true,
    schoolNights: [2],
    offerGymInBetween: true,
    estimator: straightLineEstimator,
    ...over,
  };
}

/** The district's season: once each, Tuesdays and Fridays at 6 PM, January to February 2027. */
export function districtSeason(over: Partial<PlacementInput> = {}): PlacementInput {
  return {
    teams: districtThree.map((id) => ({ id, divisionId: 'district-3' })),
    timesEachPair: 1,
    rules: allRulesOn,
    firstDate: '2027-01-05',
    lastDate: '2027-02-26',
    playingDays: [2, 5],
    times: ['18:00'],
    courts: districtThree.map((school) => ({ venueId: gymOf(school), court: 'Court 1' })),
    travel: districtTravel(),
    ...over,
  };
}
