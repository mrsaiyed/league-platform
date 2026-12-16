// A division's trips (P7 §2.1, design `docs/design/divisions-by-place.md` §5, step 2.355):
// how many of its teams have a place, its longest trip and which two teams make it, its
// usual trip (the average over every pair of placed teams) and how many trips are past the
// league's long-trip figure. Pure: the miles come from the caller (the travel estimator,
// T-1095), so the rule never knows how they were worked out. A team with no place is left
// out of every figure; a division with fewer than two placed teams has no trip at all.

/** Where a team is: the point its place was found at when it was saved (S-404). */
/** The same shape as scheduling's PlacePoint (the core index exports that one). */
export type PlacePoint = { readonly lat: number; readonly lon: number };

/** About how many miles between two places; the travel estimator answers it. */
export type MilesBetween = (from: PlacePoint, to: PlacePoint) => number;

/** A team as the trip figures read it: its place, or null for "no place yet". */
export type PlacedTeam = { readonly id: string; readonly point: PlacePoint | null };

export type LongestTrip = {
  readonly fromId: string;
  readonly toId: string;
  readonly miles: number;
};

export type DivisionTrips = {
  /** Teams with a place: the only ones the figures count. */
  readonly placed: number;
  /** Teams with no place yet, in the order given, to be named beside the figures. */
  readonly unplacedIds: readonly string[];
  /** The longest trip, the first pair in the order given on a tie; null under two placed. */
  readonly longest: LongestTrip | null;
  /** The average miles over every pair of placed teams; null under two placed. */
  readonly usual: number | null;
  /** How many pairs are past the long-trip figure, compared exactly (never rounded). */
  readonly pastLongTrip: number;
};

/** The trip figures of one division's teams. */
export function divisionTrips(
  teams: readonly PlacedTeam[],
  miles: MilesBetween,
  longTripMiles: number,
): DivisionTrips {
  const placed: { readonly id: string; readonly point: PlacePoint }[] = [];
  const unplacedIds: string[] = [];
  for (const team of teams) {
    if (team.point === null) unplacedIds.push(team.id);
    else placed.push({ id: team.id, point: team.point });
  }
  let longest: LongestTrip | null = null;
  let total = 0;
  let pairs = 0;
  let pastLongTrip = 0;
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const from = placed[i]!;
      const to = placed[j]!;
      const distance = miles(from.point, to.point);
      total += distance;
      pairs += 1;
      if (distance > longTripMiles) pastLongTrip += 1;
      if (longest === null || distance > longest.miles) {
        longest = { fromId: from.id, toId: to.id, miles: distance };
      }
    }
  }
  return {
    placed: placed.length,
    unplacedIds,
    longest,
    usual: pairs === 0 ? null : total / pairs,
    pastLongTrip,
  };
}
