// A made-up place finder and a straight-line estimator for the database's tests (step
// 2.353). The real ones are packages/providers', which the database never imports; the
// points are the made-up association's (docs/design/divisions-by-place.md section 9).
import type { PlaceFinder, PlacesTx, TravelEstimator } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { teamPlacesStore } from './team-places-store.ts';

/** ZIP codes and towns the made-up finder knows; anything else is not found. */
export const madeUpPoints: Readonly<Record<string, { lat: number; lon: number }>> = {
  '76501': { lat: 31.129, lon: -96.6831 },
  '76502': { lat: 31.1145, lon: -96.7338 },
  '76503': { lat: 31.2159, lon: -96.0919 },
  '76504': { lat: 31.071, lon: -97.3757 },
  'Rushfennel, TX': { lat: 31.071, lon: -97.3757 },
};

export const madeUpPlaces: PlaceFinder = {
  find: (text) => {
    if (text.trim() === 'Springfield') {
      return {
        kind: 'choices',
        choices: [
          { name: 'Springfield', state: 'IL', point: { lat: 39.8, lon: -89.65 } },
          { name: 'Springfield', state: 'MO', point: { lat: 37.2, lon: -93.29 } },
        ],
      };
    }
    const point = madeUpPoints[text.trim()];
    return point === undefined
      ? { kind: 'not-found' }
      : { kind: 'found', place: { name: text.trim(), state: null, point } };
  },
};

const rad = (deg: number) => (deg * Math.PI) / 180;

export const madeUpTravel: TravelEstimator = {
  estimate: (pairs) =>
    pairs.map(({ from, to }) => {
      const a =
        Math.sin(rad(to.lat - from.lat) / 2) ** 2 +
        Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(rad(to.lon - from.lon) / 2) ** 2;
      const miles = 2 * 3958.8 * Math.asin(Math.sqrt(a));
      return { miles, minutes: null, kind: 'straight-line' as const };
    }),
};

/** The place parts of a command transaction, for one scope. */
export function madeUpPlacesTx(scope: LeagueScope): PlacesTx {
  return { places: madeUpPlaces, travel: madeUpTravel, teamPlaces: teamPlacesStore(scope) };
}
