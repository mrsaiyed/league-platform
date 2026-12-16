// The straight-line travel estimator (T-1091): great-circle miles, the earth's radius
// 3,958.8 miles, no network, no minutes.
import type { PlacePoint, TravelEstimate, TravelEstimator } from '@srleagues/core';

export const earthRadiusMiles = 3958.8;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** The great-circle distance between two points in miles (the haversine formula). */
export function straightLineMiles(from: PlacePoint, to: PlacePoint): number {
  const dLat = radians(to.lat - from.lat);
  const dLon = radians(to.lon - from.lon);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadiusMiles * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function createStraightLineEstimator(): TravelEstimator {
  return {
    estimate: (pairs) =>
      pairs.map(
        (pair): TravelEstimate => ({
          miles: straightLineMiles(pair.from, pair.to),
          minutes: null,
          kind: 'straight-line',
        }),
      ),
  };
}
