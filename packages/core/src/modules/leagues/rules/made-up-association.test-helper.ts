// The made-up association of the design (`docs/design/divisions-by-place.md` §9): 24 invented
// schools in four districts, at invented points about 76 miles end to end. Test data only.
import type { MilesBetween, PlacePoint } from './division-trips.ts';
import type { SuggestionTeam } from './propose-divisions.ts';

/** Straight-line (great-circle) miles, the earth's radius 3,958.8 miles (design §3). */
export const straightMiles: MilesBetween = (from: PlacePoint, to: PlacePoint): number => {
  const radians = (degrees: number): number => (degrees * Math.PI) / 180;
  const dLat = radians(to.lat - from.lat);
  const dLon = radians(to.lon - from.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** "About N miles" (design §3): under 10 the whole number, else to the nearest 5. */
export function aboutMiles(miles: number): number {
  return miles < 10 ? Math.round(miles) : Math.round(miles / 5) * 5;
}

/** School, today's district, latitude, longitude (design §9). */
const schools: readonly (readonly [string, number, number, number])[] = [
  ['Nettlewyn Charter', 1, 31.129, -96.6831],
  ['Amberwick Collegiate', 1, 31.1145, -96.7338],
  ['Sablewynd Prep', 1, 31.3029, -96.7507],
  ['Kestrelmark STEM', 1, 31.3609, -96.6155],
  ['Dunmorrow Academy', 1, 31.1725, -96.6662],
  ['Willowquill Prep', 1, 30.6652, -96.7338],
  ['Glimmerstone Academy', 2, 31.4043, -96.8182],
  ['Hazelmoor Collegiate', 2, 31.0855, -96.6493],
  ['Pebblewick Charter', 2, 31.0855, -96.7676],
  ['Junipine STEM', 2, 31.1435, -96.6324],
  ['Umberfell Prep', 2, 31.0275, -96.9703],
  ['Briarquill Academy', 2, 31.158, -96.4297],
  ['Marrowbrook Prep', 3, 31.4478, -96.548],
  ['Cobaltine Academy', 3, 31.0565, -96.7169],
  ['Yarrowmere Charter', 3, 31.042, -96.3284],
  ['Fernquill Collegiate', 3, 31.2014, -97.0716],
  ['Tamblewick STEM', 3, 31.5348, -96.6662],
  ['Ironwhistle Academy', 3, 31.2594, -96.3791],
  ['Quarrymoor Charter', 4, 30.8536, -96.5986],
  ['Lindenquay Academy', 4, 31.013, -96.7],
  ['Elderfen Prep', 4, 30.7957, -96.7845],
  ['Vantmesa Collegiate', 4, 31.2159, -96.0919],
  ['Oakmistle Charter', 4, 30.7232, -96.5311],
  ['Rushfennel STEM', 4, 31.071, -97.3757],
];

/** The four districts' IDs, in their order. */
export const districtIds = ['district-1', 'district-2', 'district-3', 'district-4'] as const;

/** The 24 schools as the suggestion reads them: no games, no pins, nothing kept apart. */
export const madeUpSchools: readonly SuggestionTeam[] = schools.map(
  ([name, district, lat, lon]) => ({
    id: name,
    divisionId: districtIds[district - 1]!,
    point: { lat, lon },
    hasGames: false,
    pinnedTo: null,
    keptApart: null,
  }),
);
