// A suggestion of divisions by distance as Season → Divisions shows it (step 2.358; P7 §2.1,
// S-407, S-417, S-418; T-1095, T-1096, T-1138; design divisions-by-place §6). The leagues
// module's pure rule (proposeDivisions) makes the groups; this file gives it the season's
// teams of one level with their places, games and pins, lays the admin's hand moves over its
// answer, and says each group's trips as the divisions check does (checkDivision), so the
// screen and `Use these divisions` read the same thing. Nothing is saved here.
import {
  newGroupKey,
  proposeDivisions,
  type DivisionRecord,
  type DivisionSuggestionProblem,
  type SuggestionTeam,
} from '../leagues/index.ts';
import type { PlacePoint, TravelEstimator } from '../scheduling/index.ts';
import { checkDivision, type CheckedTrip } from './division-check.ts';
import { resolveTeamPlace, type TeamPlaceRow } from './team-place.ts';

/** A team of the level as read for a suggestion. */
export type LevelTeam = {
  readonly row: TeamPlaceRow;
  readonly version: number;
  /** Games in the season, played or to play, the draft's too: it stays (S-326). */
  readonly hasGames: boolean;
};

/** A team placed in a group by the admin: pinned there, or moved there by hand (S-417). */
export type PlacedByHand = { readonly teamId: string; readonly key: string };

export type SuggestedTeam = {
  readonly teamId: string;
  readonly name: string;
  readonly point: PlacePoint | null;
  /** The division it is in today, or null for none. */
  readonly fromDivisionId: string | null;
  readonly hasGames: boolean;
  readonly pinned: boolean;
  readonly movedByHand: boolean;
};

export type SuggestedDivision = {
  /** An existing division's id, or `new:N` for a new one. */
  readonly key: string;
  /** The existing division it takes the name, color and order of, or null. */
  readonly divisionId: string | null;
  readonly name: string | null;
  readonly color: string | null;
  /** For a new division: its number among the new ones (1, 2, ...). */
  readonly newNumber: number | null;
  readonly teams: readonly SuggestedTeam[];
  readonly longest: CheckedTrip | null;
  readonly usualMiles: number | null;
  readonly longTrips: number;
};

export type DivisionsSuggested = {
  readonly longTripMiles: number;
  readonly count: number;
  readonly evenSizes: boolean;
  readonly arrangement: number;
  readonly arrangements: number;
  /** The longest trip of any division of the level today. */
  readonly todayLongest: CheckedTrip | null;
  /** Why no suggestion could be made, or null. */
  readonly problem: DivisionSuggestionProblem | null;
  readonly groups: readonly SuggestedDivision[];
  /** Teams whose division changes, hand moves included. */
  readonly moved: readonly string[];
  /** Teams not in the suggestion: they stay where they are. */
  readonly leftOut: readonly {
    readonly teamId: string;
    readonly name: string;
    readonly reason: 'noPlace' | 'hasGames';
  }[];
  /** Existing divisions left with no team. */
  readonly emptied: readonly string[];
  /** What `Use these divisions` names, so a change since refuses the save (T-1096). */
  readonly basis: {
    readonly teams: readonly { readonly teamId: string; readonly version: number }[];
    readonly divisions: readonly { readonly divisionId: string; readonly version: number }[];
  };
};

export type SuggestionAsked = {
  readonly count: number;
  readonly evenSizes: boolean;
  readonly arrangement: number;
  readonly pins: readonly PlacedByHand[];
  readonly moves: readonly PlacedByHand[];
};

/** The keys a group of this suggestion may have: the level's divisions, then new ones. */
export function groupKeys(level: readonly DivisionRecord[], count: number): string[] {
  const keys = level.map((d) => d.id);
  for (let n = 1; keys.length < count; n += 1) keys.push(newGroupKey(n));
  return keys;
}

/** Straight-line miles from one estimate of every pair, so the rule asks nothing twice. */
function milesOf(points: readonly PlacePoint[], travel: TravelEstimator) {
  const key = (p: PlacePoint) => `${p.lat},${p.lon}`;
  const unique = [...new Map(points.map((p) => [key(p), p])).values()];
  const pairs: { from: PlacePoint; to: PlacePoint }[] = [];
  unique.forEach((from, i) => unique.slice(i + 1).forEach((to) => pairs.push({ from, to })));
  const estimates = pairs.length === 0 ? [] : travel.estimate(pairs);
  const table = new Map<string, number>();
  pairs.forEach(({ from, to }, i) => {
    const miles = estimates[i]?.miles ?? 0;
    table.set(`${key(from)}|${key(to)}`, miles);
    table.set(`${key(to)}|${key(from)}`, miles);
  });
  return (from: PlacePoint, to: PlacePoint) =>
    key(from) === key(to) ? 0 : (table.get(`${key(from)}|${key(to)}`) ?? 0);
}

/** The suggestion for one level, the admin's hand moves laid over the rule's answer. */
export function suggestDivisionsFor(
  level: readonly DivisionRecord[],
  teams: readonly LevelTeam[],
  asked: SuggestionAsked,
  travel: TravelEstimator,
  longTripMiles: number,
): DivisionsSuggested {
  const keys = groupKeys(level, asked.count);
  const known = (key: string) => keys.includes(key);
  const byTeam = (list: readonly PlacedByHand[]) =>
    new Map(list.filter((p) => known(p.key)).map((p) => [p.teamId, p.key]));
  const pins = byTeam(asked.pins);
  const moves = byTeam(asked.moves);
  const pointOf = new Map(teams.map((t) => [t.row.teamId, resolveTeamPlace(t.row).point]));
  const points = [...pointOf.values()].flatMap((p) => (p === null ? [] : [p]));
  const miles = milesOf(points, travel);
  const today = level.map((d) =>
    checkDivision(
      d.id,
      teams.filter((t) => t.row.divisionId === d.id).map((t) => t.row),
      travel,
      longTripMiles,
    ),
  );
  const todayLongest = today.reduce<CheckedTrip | null>(
    (worst, d) =>
      d.longest !== null && (worst === null || d.longest.miles > worst.miles) ? d.longest : worst,
    null,
  );
  const basis = {
    teams: teams.map((t) => ({ teamId: t.row.teamId, version: t.version })),
    divisions: level.map((d) => ({ divisionId: d.id, version: d.version })),
  };
  const nameOf = new Map(teams.map((t) => [t.row.teamId, t.row.name]));
  const input: SuggestionTeam[] = teams.map((t) => ({
    id: t.row.teamId,
    divisionId: t.row.divisionId,
    point: pointOf.get(t.row.teamId) ?? null,
    hasGames: t.hasGames,
    pinnedTo: pins.get(t.row.teamId) ?? null,
    keptApart: null,
  }));
  const answer = proposeDivisions({
    teams: input,
    divisionIds: level.map((d) => d.id),
    count: asked.count,
    evenSizes: asked.evenSizes,
    longTripMiles,
    arrangement: asked.arrangement,
    miles,
  });
  const base = {
    longTripMiles,
    count: asked.count,
    evenSizes: asked.evenSizes,
    arrangement: asked.arrangement,
    todayLongest,
    basis,
  };
  if (!answer.ok) {
    return {
      ...base,
      arrangements: 1,
      problem: answer.problem,
      groups: [],
      moved: [],
      leftOut: [],
      emptied: [],
    };
  }
  const { suggestion } = answer;
  // The hand moves, laid over the answer: a team with games never moves (S-326).
  const keyOf = new Map<string, string>();
  for (const group of suggestion.groups) for (const id of group.teamIds) keyOf.set(id, group.key);
  const team = new Map(teams.map((t) => [t.row.teamId, t]));
  for (const [teamId, key] of moves) {
    if (keyOf.has(teamId) && team.get(teamId)?.hasGames === false) keyOf.set(teamId, key);
  }
  let newNumber = 0;
  const groups: SuggestedDivision[] = keys
    .filter(
      (key) => suggestion.groups.some((g) => g.key === key) || [...keyOf.values()].includes(key),
    )
    .map((key) => {
      const division = level.find((d) => d.id === key) ?? null;
      const members = teams.filter((t) => keyOf.get(t.row.teamId) === key);
      const check = checkDivision(
        division?.id ?? null,
        members.map((t) => t.row),
        travel,
        longTripMiles,
      );
      if (division === null) newNumber += 1;
      return {
        key,
        divisionId: division?.id ?? null,
        name: division?.name ?? null,
        color: division?.color ?? null,
        newNumber: division === null ? newNumber : null,
        teams: members.map((t) => ({
          teamId: t.row.teamId,
          name: t.row.name,
          point: pointOf.get(t.row.teamId) ?? null,
          fromDivisionId: t.row.divisionId,
          hasGames: t.hasGames,
          pinned: pins.has(t.row.teamId),
          movedByHand: moves.has(t.row.teamId) && !t.hasGames,
        })),
        longest: check.longest,
        usualMiles: check.usualMiles,
        longTrips: check.longTrips,
      };
    });
  const moved = teams
    .filter((t) => {
      const key = keyOf.get(t.row.teamId);
      return key !== undefined && key !== t.row.divisionId;
    })
    .map((t) => t.row.teamId);
  return {
    ...base,
    arrangements: suggestion.arrangements,
    problem: null,
    groups,
    moved,
    leftOut: suggestion.leftOut.map((l) => ({ ...l, name: nameOf.get(l.teamId) ?? '' })),
    emptied: level
      .filter((d) => !groups.some((g) => g.key === d.id && g.teams.length > 0))
      .map((d) => d.id),
  };
}
