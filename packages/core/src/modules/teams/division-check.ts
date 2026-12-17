// Divisions checked for long trips (step 2.357; P7 §2.1, S-405, S-408, S-413, T-1098). For
// each division of a season: its teams with their points, the longest trip (the two teams
// farthest apart), the usual trip (the average over every pair in it) and how many trips
// are past the league's long-trip figure. A trip is one pair of teams. A division with
// fewer than two placed teams says nothing of miles; teams with no place are named. The
// figures are straight-line miles, exact (a warning compares the exact figure, never the
// rounded one, design §3). Staff only, as every place is (T-1094).
import type { PlacePoint, TravelEstimator } from '../scheduling/index.ts';
import { resolveTeamPlace, type TeamPlaceRow } from './team-place.ts';

/** One team of a division, with its point or none ("no place yet"). */
export type CheckedTeam = {
  readonly teamId: string;
  readonly name: string;
  readonly point: PlacePoint | null;
};

/** The trip between two teams, in exact straight-line miles. */
export type CheckedTrip = {
  readonly fromTeamId: string;
  readonly fromName: string;
  readonly toTeamId: string;
  readonly toName: string;
  readonly miles: number;
};

/** One division as checked; `divisionId` null holds the teams in no division. */
export type DivisionCheck = {
  readonly divisionId: string | null;
  /** By name, as the places list them. */
  readonly teams: readonly CheckedTeam[];
  /** Null when fewer than two of its teams have a place. */
  readonly longest: CheckedTrip | null;
  /** The average trip over every pair of placed teams; null as `longest` is. */
  readonly usualMiles: number | null;
  /** How many trips (pairs) are past the long-trip figure. */
  readonly longTrips: number;
};

/** The season's divisions as checked, with the figure they were checked against. */
export type DivisionsCheck = {
  readonly longTripMiles: number;
  readonly divisions: readonly DivisionCheck[];
};

/** Checks one division's teams against the long-trip figure. */
export function checkDivision(
  divisionId: string | null,
  rows: readonly TeamPlaceRow[],
  travel: TravelEstimator,
  longTripMiles: number,
): DivisionCheck {
  const teams: CheckedTeam[] = rows.map((row) => ({
    teamId: row.teamId,
    name: row.name,
    point: resolveTeamPlace(row).point,
  }));
  const placed = teams.flatMap((team) =>
    team.point === null ? [] : [{ ...team, point: team.point }],
  );
  const pairs: { from: (typeof placed)[number]; to: (typeof placed)[number] }[] = [];
  placed.forEach((from, i) => {
    for (const to of placed.slice(i + 1)) pairs.push({ from, to });
  });
  if (pairs.length === 0)
    return { divisionId, teams, longest: null, usualMiles: null, longTrips: 0 };
  const estimates = travel.estimate(
    pairs.map(({ from, to }) => ({ from: from.point, to: to.point })),
  );
  let longest: CheckedTrip | null = null;
  let total = 0;
  let longTrips = 0;
  pairs.forEach(({ from, to }, i) => {
    const miles = estimates[i]?.miles ?? 0;
    total += miles;
    if (miles > longTripMiles) longTrips += 1;
    if (longest === null || miles > longest.miles) {
      longest = {
        fromTeamId: from.teamId,
        fromName: from.name,
        toTeamId: to.teamId,
        toName: to.name,
        miles,
      };
    }
  });
  return { divisionId, teams, longest, usualMiles: total / pairs.length, longTrips };
}

/** Every division of the season's teams, in the order each first appears; no division last. */
export function checkDivisions(
  rows: readonly TeamPlaceRow[],
  travel: TravelEstimator,
  longTripMiles: number,
): DivisionsCheck {
  const groups = new Map<string | null, TeamPlaceRow[]>();
  for (const row of rows) {
    const group = groups.get(row.divisionId);
    if (group === undefined) groups.set(row.divisionId, [row]);
    else group.push(row);
  }
  const ids = [...groups.keys()].sort((a, b) => (a === null ? 1 : b === null ? -1 : 0));
  return {
    longTripMiles,
    divisions: ids.map((id) => checkDivision(id, groups.get(id) ?? [], travel, longTripMiles)),
  };
}
