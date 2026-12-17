// Travel in the schedule maker (P7 §4.1 "Travel", §4.2; S-409 to S-412; T-1097): the pieces
// `placeSchedule` weighs beside its fairness rules, and the travel part of the fairness report.
// Pure: every mile comes from the estimator, asked once for every pair of places.
import type { PlacePoint } from '../ports.ts';
import type { GymOffer, Pairing, TeamTravel, TravelIssue, TravelReport } from './pairing-types.ts';
import type { PlacementTravel, SeasonCourt } from './placement-types.ts';
import type { ScheduleGame } from './schedule-types.ts';

/**
 * A gym in between is offered only when the longer of its two trips is at least this many
 * miles shorter than the game's longer trip as placed (S-445, step 2.363 round 2): the long
 * drive is what a gym in between is for, and a mile or two is not worth a change.
 */
export const gymInBetweenSaving = 10;

/** A game as travel reads it: where it is, who is at home, when. */
export type TravelGame = Pairing & { venueId: string | null; date: string };

/** What `placeSchedule` asks of travel while it places games. */
export type TravelPlan = {
  readonly longTripMiles: number;
  readonly shareLongTripsFairly: boolean;
  /** The school nights when "No long trips on school nights" is on; else none. */
  readonly schoolNights: ReadonlySet<number>;
  /** The team's home gym when one of its courts is ticked, else null (S-412). */
  homeVenue(teamId: string): string | null;
  /**
   * The visitor's trip before the game has a place: to the home team's ticked home gym when
   * that has a place, else to the home team's place. Null when either place is unknown.
   */
  expectedTrip(homeTeamId: string, awayTeamId: string): number | null;
  /** Whether the game, placed or not, should be kept off school nights. */
  avoidsSchoolNight(game: Pairing & { venueId?: string | null }): boolean;
  /** A team's trip to a game: null when the team or the game has no place. */
  tripTo(teamId: string, game: TravelGame): number | null;
  isSchoolNight(date: string): boolean;
};

/**
 * Reads the travel part of the input once: places by team and venue, the miles of every pair
 * of places (one estimator call, T-1091), and which home gyms are among the ticked courts.
 * A long-trip figure that is not a number of 0 or more makes no trip long; school nights that
 * are not a day of the week are ignored: travel never refuses a schedule (S-409).
 */
export function travelPlan(travel: PlacementTravel, courts: readonly SeasonCourt[]): TravelPlan {
  const ticked = new Set(courts.flatMap((c) => (c.venueId === null ? [] : [c.venueId])));
  const teamPoint = new Map<string, PlacePoint>();
  const homeVenue = new Map<string, string>();
  for (const t of travel.teams) {
    if (t.point !== null && validPoint(t.point)) teamPoint.set(t.teamId, t.point);
    if (t.homeVenueId !== null && ticked.has(t.homeVenueId)) homeVenue.set(t.teamId, t.homeVenueId);
  }
  const venuePoint = new Map<string, PlacePoint>();
  for (const v of travel.venues) {
    if (v.point !== null && validPoint(v.point)) venuePoint.set(v.venueId, v.point);
  }
  const miles = milesTable([...teamPoint.values(), ...venuePoint.values()], travel);
  const figure =
    Number.isFinite(travel.longTripMiles) && travel.longTripMiles >= 0
      ? travel.longTripMiles
      : Infinity;
  const schoolNights = new Set(
    travel.noLongTripsOnSchoolNights
      ? travel.schoolNights.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : [],
  );

  const placeOf = (game: TravelGame): PlacePoint | null =>
    (game.venueId === null ? undefined : venuePoint.get(game.venueId)) ??
    teamPoint.get(game.homeTeamId) ??
    null;
  const tripTo = (teamId: string, game: TravelGame): number | null => {
    const from = teamPoint.get(teamId);
    const to = placeOf(game);
    return from === undefined || to === null ? null : miles(from, to);
  };
  const expectedTrip = (homeTeamId: string, awayTeamId: string): number | null => {
    const venueId = homeVenue.get(homeTeamId) ?? null;
    return tripTo(awayTeamId, { homeTeamId, awayTeamId, venueId, date: '' });
  };
  const longest = (game: Pairing & { venueId?: string | null }): number => {
    if (game.venueId === undefined) return expectedTrip(game.homeTeamId, game.awayTeamId) ?? 0;
    const placed = { ...game, venueId: game.venueId, date: '' };
    return Math.max(tripTo(game.homeTeamId, placed) ?? 0, tripTo(game.awayTeamId, placed) ?? 0);
  };
  return {
    longTripMiles: figure,
    shareLongTripsFairly: travel.shareLongTripsFairly,
    schoolNights,
    homeVenue: (teamId) => homeVenue.get(teamId) ?? null,
    expectedTrip,
    avoidsSchoolNight: (game) => schoolNights.size > 0 && longest(game) > figure,
    tripTo,
    isSchoolNight: (date) => schoolNights.has(weekday(date)),
  };
}

/**
 * Chooses who is at home in each game not yet placed so that long trips are shared (S-409):
 * a game is turned round while that lowers, over its two teams, (home − away)² plus twice
 * (long trips made − long trips hosted)². Locked games count but never turn. Each turn kept
 * lowers the sum, so it ends; the games are tried in the order given, so it is repeatable.
 */
export function shareLongTrips<T extends Pairing>(
  games: T[],
  locked: readonly Pairing[],
  plan: TravelPlan,
): void {
  const lean = new Map<string, number>(); // home games less away games
  const longLean = new Map<string, number>(); // long trips made less long trips hosted
  const add = (m: Map<string, number>, team: string, by: number): void => {
    m.set(team, (m.get(team) ?? 0) + by);
  };
  const count = (g: Pairing, by: number): void => {
    add(lean, g.homeTeamId, by);
    add(lean, g.awayTeamId, -by);
    if ((plan.expectedTrip(g.homeTeamId, g.awayTeamId) ?? 0) > plan.longTripMiles) {
      add(longLean, g.awayTeamId, by);
      add(longLean, g.homeTeamId, -by);
    }
  };
  const cost = (teams: readonly string[]): number =>
    teams.reduce((sum, t) => sum + (lean.get(t) ?? 0) ** 2 + 2 * (longLean.get(t) ?? 0) ** 2, 0);
  for (const g of locked) count(g, 1);
  for (const g of games) count(g, 1);
  for (let improved = true; improved; ) {
    improved = false;
    for (const g of games) {
      const teams = [g.homeTeamId, g.awayTeamId];
      const before = cost(teams);
      count(g, -1);
      const turned = { homeTeamId: g.awayTeamId, awayTeamId: g.homeTeamId };
      count(turned, 1);
      if (cost(teams) < before) {
        g.homeTeamId = turned.homeTeamId;
        g.awayTeamId = turned.awayTeamId;
        improved = true;
      } else {
        count(turned, -1);
        count(g, 1);
      }
    }
  }
}

/**
 * The travel part of the fairness report (P7 §4.2): each team's long trips and season miles,
 * what could not be kept, and the gyms in between offered. Postponed and cancelled games are
 * not counted.
 */
export function travelReport(
  teamIds: readonly string[],
  games: readonly ScheduleGame[],
  travel: PlacementTravel,
  plan: TravelPlan,
): TravelReport {
  const live = games.filter((g) => g.status !== 'postponed' && g.status !== 'cancelled');
  const placedTeams = new Set(
    travel.teams.filter((t) => t.point !== null && validPoint(t.point)).map((t) => t.teamId),
  );
  const figure = plan.longTripMiles;
  const teams = new Map<string, TeamTravel>(
    teamIds.map((teamId) => [
      teamId,
      {
        teamId,
        placed: placedTeams.has(teamId),
        longTripsAway: 0,
        longPairings: 0,
        seasonMiles: 0,
      },
    ]),
  );
  const issues: TravelIssue[] = [];
  const offers: GymOffer[] = [];
  let longTrips = 0;
  let onSchoolNights = 0;
  const longGameIds: string[] = [];

  const venuesWithPlaces = travel.venues.filter((v) => v.point !== null && validPoint(v.point));
  const offering = travel.offerGymInBetween && venuesWithPlaces.length >= 2;

  for (const g of live) {
    const trip = (teamId: string): number => plan.tripTo(teamId, g) ?? 0;
    const home = trip(g.homeTeamId);
    const away = trip(g.awayTeamId);
    const longer = Math.max(home, away);
    for (const [teamId, miles] of [
      [g.homeTeamId, home],
      [g.awayTeamId, away],
    ] as const) {
      const t = teams.get(teamId);
      if (!t) continue;
      t.seasonMiles += 2 * miles;
      if (miles > figure) t.longTripsAway += 1;
      if (longer > figure) t.longPairings += 1;
    }
    const homeGym = plan.homeVenue(g.homeTeamId);
    if (homeGym !== null && g.venueId !== homeGym) {
      issues.push({
        rule: 'home-game-at-home-gym',
        gameId: g.id,
        teamId: g.homeTeamId,
        venueId: g.venueId,
      });
    }
    if (longer <= figure) continue;
    longTrips += 1;
    longGameIds.push(g.id);
    if (plan.isSchoolNight(g.date)) {
      onSchoolNights += 1;
      issues.push({ rule: 'no-long-trips-on-school-nights', gameId: g.id, date: g.date });
    }
    if (!offering) continue;
    let best: GymOffer | null = null;
    for (const v of venuesWithPlaces) {
      if (v.venueId === g.venueId) continue;
      const there = { ...g, venueId: v.venueId };
      const h = plan.tripTo(g.homeTeamId, there);
      const a = plan.tripTo(g.awayTeamId, there);
      if (h === null || a === null) continue;
      // Only past a real drop of the long trip (S-445): the longer of the two trips there at
      // least this much shorter than the game's longer trip as placed.
      if (Math.max(h, a) > longer - gymInBetweenSaving) continue;
      if (best === null || h + a < best.homeTeamMiles + best.awayTeamMiles - 1e-9) {
        best = {
          gameId: g.id,
          venueId: v.venueId,
          homeTeamMiles: h,
          awayTeamMiles: a,
          longerMiles: longer,
          longerTeamId: home >= away ? g.homeTeamId : g.awayTeamId,
        };
      }
    }
    if (best) offers.push(best);
  }

  // The biggest drop of the long trip first; the same drop keeps the games' order (S-445).
  const drop = (o: GymOffer): number => o.longerMiles - Math.max(o.homeTeamMiles, o.awayTeamMiles);
  offers.sort((x, y) => drop(y) - drop(x));

  if (plan.shareLongTripsFairly) {
    for (const t of teams.values()) {
      if (t.longPairings >= 2 && t.longTripsAway === t.longPairings) {
        issues.push({
          rule: 'share-long-trips-fairly',
          teamId: t.teamId,
          longTripsAway: t.longTripsAway,
          longPairings: t.longPairings,
        });
      }
    }
  }
  return {
    longTripMiles: figure,
    teams: [...teams.values()],
    longGameIds,
    longTrips,
    longTripsOnSchoolNights: onSchoolNights,
    issues,
    offers,
  };
}

/** The day of the week of a YYYY-MM-DD date, 0 for Sunday; -1 for no date. */
function weekday(date: string): number {
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(time) ? -1 : new Date(time).getUTCDay();
}

function validPoint(p: PlacePoint): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lon);
}

/** Miles between any two of the places, the estimator asked once for every pair (T-1091). */
function milesTable(
  points: readonly PlacePoint[],
  travel: PlacementTravel,
): (from: PlacePoint, to: PlacePoint) => number {
  const key = (p: PlacePoint): string => `${p.lat},${p.lon}`;
  const unique = [...new Map(points.map((p) => [key(p), p])).values()];
  const pairs: { from: PlacePoint; to: PlacePoint }[] = [];
  for (const [i, from] of unique.entries()) {
    for (const to of unique.slice(i + 1)) pairs.push({ from, to });
  }
  const answers = pairs.length === 0 ? [] : travel.estimator.estimate(pairs);
  const table = new Map<string, number>();
  pairs.forEach((pair, i) => {
    const miles = answers[i]?.miles ?? 0;
    const safe = Number.isFinite(miles) && miles > 0 ? miles : 0;
    table.set(`${key(pair.from)}|${key(pair.to)}`, safe);
    table.set(`${key(pair.to)}|${key(pair.from)}`, safe);
  });
  return (from, to) => (key(from) === key(to) ? 0 : (table.get(`${key(from)}|${key(to)}`) ?? 0));
}
