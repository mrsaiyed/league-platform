// The made-up association of the design (`docs/design/divisions-by-place.md` §9): 24 invented
// schools in four districts, at invented points about 76 miles end to end. Test data only.
import type { MilesBetween, PlacePoint } from './division-trips.ts';
import {
  schools,
  straightLineMiles,
} from '../../../command/testing/made-up-schools.test-helper.ts';
import type { SuggestionTeam } from './propose-divisions.ts';

/** Straight-line (great-circle) miles, the earth's radius 3,958.8 miles (design §3). */
export const straightMiles: MilesBetween = straightLineMiles;

/** "About N miles" (design §3): under 10 the whole number, else to the nearest 5. */
export function aboutMiles(miles: number): number {
  return miles < 10 ? Math.round(miles) : Math.round(miles / 5) * 5;
}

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
