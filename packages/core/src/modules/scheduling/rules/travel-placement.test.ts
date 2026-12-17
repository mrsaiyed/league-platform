import { roundedMiles } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { straightLineMiles } from '../../../command/testing/made-up-schools.test-helper.ts';
import { findClashes } from './find-clashes.ts';
import {
  districtSeason,
  districtThree,
  districtTravel,
  gymOf,
  straightLineEstimator,
} from './made-up-district.test-helper.ts';
import type { FairnessRules, Pairing, PairingTeam } from './pairing-types.ts';
import { placeSchedule, strictRules } from './place-schedule.ts';
import { gymInBetweenSaving, travelReport } from './travel-placement.ts';
import type { PlacementInput, PlacementResult, PlacementTravel } from './placement-types.ts';
import { randomFrom } from './pairings.test-helper.ts';
import type { ScheduleGame } from './schedule-types.ts';

type Placed = Extract<PlacementResult, { ok: true }>;

function placed(input: PlacementInput): Placed {
  const result = placeSchedule(input);
  if (!result.ok) throw new Error(`not placed: ${JSON.stringify(result.error)}`);
  return result;
}

/** The same input with no travel part at all. */
function withoutTravel(input: PlacementInput): PlacementInput {
  const { travel: _left, ...rest } = input;
  return rest;
}

function travelOf(result: Placed): NonNullable<Placed['report']['travel']> {
  const travel = result.report.travel;
  if (!travel) throw new Error('no travel in the report');
  return travel;
}

const weekday = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();
const TUESDAY = 2;
const FRIDAY = 5;

/** The points of the district, read back from the travel input (never written here). */
const points = new Map(
  districtTravel().teams.map((t) => [t.teamId, t.point ?? { lat: 0, lon: 0 }]),
);
const miles = (a: string, b: string): number =>
  straightLineMiles(points.get(a) ?? { lat: 0, lon: 0 }, points.get(b) ?? { lat: 0, lon: 0 });
/** Each school plays at its own gym, so a game's longer trip is the distance between the two. */
const isLong = (g: Pairing): boolean => miles(g.homeTeamId, g.awayTeamId) > 30;
const RUSHFENNEL = 'Rushfennel STEM';
const PEBBLEWICK = 'Pebblewick Charter';
const arrangements = Array.from({ length: 12 }, (_, i) => i);

describe('travel in the schedule maker: District 3 of the made-up association (picture 5)', () => {
  it('plays each school’s home games at its own gym', () => {
    for (const arrangement of arrangements) {
      const result = placed(districtSeason({ arrangement }));
      expect(result.unplaced, `arrangement ${arrangement}`).toEqual([]);
      expect(result.games).toHaveLength(15);
      for (const g of result.games) {
        expect(g.venueId, `arrangement ${arrangement}`).toBe(gymOf(g.homeTeamId));
      }
      expect(travelOf(result).issues, `arrangement ${arrangement}`).toEqual([]);
    }
  });

  it('has Rushfennel STEM travel to 1 or 2 of its 3 long pairings, never none or all', () => {
    for (const arrangement of arrangements) {
      const result = placed(districtSeason({ arrangement }));
      const long = result.games.filter(
        (g) => isLong(g) && [g.homeTeamId, g.awayTeamId].includes(RUSHFENNEL),
      );
      expect(long).toHaveLength(3);
      const away = long.filter((g) => g.awayTeamId === RUSHFENNEL).length;
      expect([1, 2], `arrangement ${arrangement}`).toContain(away);
      const row = travelOf(result).teams.find((t) => t.teamId === RUSHFENNEL);
      expect(row).toMatchObject({ longTripsAway: away, longPairings: 3, placed: true });
    }
  });

  it('puts all long trips on Fridays with Tuesday a school night', () => {
    for (const arrangement of arrangements) {
      const result = placed(districtSeason({ arrangement }));
      const long = result.games.filter(isLong);
      expect(long).toHaveLength(3);
      for (const g of long) expect(weekday(g.date), `arrangement ${arrangement}`).toBe(FRIDAY);
      expect(travelOf(result)).toMatchObject({ longTrips: 3, longTripsOnSchoolNights: 0 });
    }
  });

  it('offers Umberfell Prep Gym for the game of Pebblewick Charter and Rushfennel STEM (S-445: 35 to 25)', () => {
    for (const arrangement of arrangements) {
      const result = placed(districtSeason({ arrangement }));
      const game = result.games.find(
        (g) =>
          [g.homeTeamId, g.awayTeamId].includes(PEBBLEWICK) &&
          [g.homeTeamId, g.awayTeamId].includes(RUSHFENNEL),
      );
      const offer = travelOf(result).offers.find((o) => o.gameId === game?.id);
      expect(offer?.venueId, `arrangement ${arrangement}`).toBe(gymOf('Umberfell Prep'));
      const rush = game?.homeTeamId === RUSHFENNEL ? offer?.homeTeamMiles : offer?.awayTeamMiles;
      const peb = game?.homeTeamId === PEBBLEWICK ? offer?.homeTeamMiles : offer?.awayTeamMiles;
      // As the picture says them: "about 25 miles from Rushfennel and about 15 from Pebblewick".
      expect(roundedMiles(rush ?? 0)).toBe(25);
      expect(roundedMiles(peb ?? 0)).toBe(15);
      expect(roundedMiles(offer?.longerMiles ?? 0)).toBe(35);
      // The long trip as placed is the visitor's: the home team plays at its home gym.
      expect(offer?.longerTeamId).toBe(game?.awayTeamId);
      // One offer a long game, none for a short one.
      expect(
        travelOf(result)
          .offers.map((o) => o.gameId)
          .sort(),
      ).toEqual(
        result.games
          .filter(isLong)
          .map((g) => g.id)
          .sort(),
      );
    }
  });

  it('offers a gym in between only when its longer trip is 10 miles shorter than the long trip (S-445)', () => {
    const result = placed(districtSeason({ arrangement: arrangements[0] ?? 0 }));
    const first = result.games[0];
    if (first === undefined) throw new Error('no game placed');
    const umberfell = gymOf('Umberfell Prep');
    const far = gymOf('Amberwick Collegiate');
    const own = gymOf('Rushfennel STEM');
    // Trips by team and venue, in miles: Pebblewick at home, Rushfennel visiting.
    const trips: Record<string, number> = {
      [`${PEBBLEWICK}|${umberfell}`]: 15,
      [`${RUSHFENNEL}|${umberfell}`]: 25,
      [`${PEBBLEWICK}|${far}`]: 40,
      [`${RUSHFENNEL}|${far}`]: 40,
      [`${PEBBLEWICK}|${own}`]: 35,
      [`${RUSHFENNEL}|${own}`]: 0,
    };
    const travel = districtTravel({});
    const report = (venueId: string, tweak: Record<string, number> = {}) =>
      travelReport(
        [PEBBLEWICK, RUSHFENNEL],
        [{ ...first, homeTeamId: RUSHFENNEL, awayTeamId: PEBBLEWICK, venueId }],
        travel,
        {
          longTripMiles: 30,
          shareLongTripsFairly: false,
          schoolNights: new Set(),
          homeVenue: () => null,
          expectedTrip: () => null,
          avoidsSchoolNight: () => false,
          isSchoolNight: () => false,
          tripTo: (teamId, game) =>
            tweak[`${teamId}|${game.venueId}`] ?? trips[`${teamId}|${game.venueId}`] ?? 999,
        },
      ).offers;
    // 75 today (at Rushfennel's own gym), 45 + 30 at Umberfell: the long trip drops by 30.
    const split = report(own, {
      [`${PEBBLEWICK}|${own}`]: 75,
      [`${PEBBLEWICK}|${umberfell}`]: 45,
      [`${RUSHFENNEL}|${umberfell}`]: 30,
    });
    expect(split.map((o) => [o.venueId, o.longerMiles, o.longerTeamId])).toEqual([
      [umberfell, 75, PEBBLEWICK],
    ]);
    // 55 today, 48 + 10 there: a 7-mile drop, refused (and Amberwick, 50 + 40, too).
    expect(
      report(own, {
        [`${PEBBLEWICK}|${own}`]: 55,
        [`${PEBBLEWICK}|${far}`]: 50,
        [`${PEBBLEWICK}|${umberfell}`]: 48,
        [`${RUSHFENNEL}|${umberfell}`]: 10,
      }),
    ).toEqual([]);
    // Exactly the figure is enough: 35 today, 25 + 15 there.
    expect(report(own).map((o) => o.venueId)).toEqual([umberfell]);
    // 40 + 40 today: Umberfell (15 + 25) and Amberwick's rival at 30 + 30 both drop the long
    // trip by 10 or more; the fewer miles for the two together wins.
    const level = report(own, {
      [`${PEBBLEWICK}|${own}`]: 40,
      [`${RUSHFENNEL}|${own}`]: 40,
      [`${PEBBLEWICK}|${far}`]: 30,
      [`${RUSHFENNEL}|${far}`]: 30,
    });
    expect(level.map((o) => o.venueId)).toEqual([umberfell]);
    // 40 + 40 today, 35 + 5 there: the two together save 40, but the long trip drops only 5.
    expect(
      report(own, {
        [`${PEBBLEWICK}|${own}`]: 40,
        [`${RUSHFENNEL}|${own}`]: 40,
        [`${PEBBLEWICK}|${umberfell}`]: 35,
        [`${RUSHFENNEL}|${umberfell}`]: 5,
        [`${PEBBLEWICK}|${far}`]: 45,
      }),
    ).toEqual([]);
    expect(gymInBetweenSaving).toBe(10);
  });

  it('lists the offers with the biggest drop of the long trip first (S-445)', () => {
    const result = placed(districtSeason({ arrangement: arrangements[0] ?? 0 }));
    const offers = travelOf(result).offers;
    const drops = offers.map((o) => o.longerMiles - Math.max(o.homeTeamMiles, o.awayTeamMiles));
    expect(drops.length).toBeGreaterThan(0);
    expect(drops).toEqual([...drops].sort((x, y) => y - x));
    for (const d of drops) expect(d).toBeGreaterThanOrEqual(gymInBetweenSaving);
  });

  it('counts each school’s season miles as its trips there and back', () => {
    const result = placed(districtSeason());
    for (const row of travelOf(result).teams) {
      const expected = result.games
        .filter((g) => g.awayTeamId === row.teamId)
        .reduce((sum, g) => sum + 2 * miles(row.teamId, g.homeTeamId), 0);
      expect(row.seasonMiles).toBeCloseTo(expected, 6);
      expect(row.longTripsAway).toBe(
        result.games.filter((g) => g.awayTeamId === row.teamId && isLong(g)).length,
      );
    }
  });

  it('gives a league with only Tuesdays a full schedule, the long trips listed as not kept', () => {
    const result = placed(districtSeason({ playingDays: [TUESDAY] }));
    expect(result.unplaced).toEqual([]);
    expect(result.games).toHaveLength(15);
    const travel = travelOf(result);
    expect(travel).toMatchObject({ longTrips: 3, longTripsOnSchoolNights: 3 });
    expect(travel.issues.map((i) => i.rule)).toEqual([
      'no-long-trips-on-school-nights',
      'no-long-trips-on-school-nights',
      'no-long-trips-on-school-nights',
    ]);
    expect(travel.issues.map((i) => ('gameId' in i ? i.gameId : '')).sort()).toEqual(
      result.games
        .filter(isLong)
        .map((g) => g.id)
        .sort(),
    );
  });

  it('gives the same schedule for the same inputs', () => {
    for (const arrangement of arrangements) {
      expect(placeSchedule(districtSeason({ arrangement }))).toEqual(
        placeSchedule(districtSeason({ arrangement })),
      );
    }
  });

  it('with sharing off, keeps the pairings’ own home teams; with it on, it may turn them', () => {
    const orientation = (r: Placed): string[] =>
      r.games.map((g) => `${g.homeTeamId}|${g.awayTeamId}`).sort();
    const plain = placed(withoutTravel(districtSeason()));
    let turned = 0;
    for (const arrangement of arrangements) {
      const off = placed(
        districtSeason({ arrangement, travel: districtTravel({ shareLongTripsFairly: false }) }),
      );
      const without = placed(withoutTravel(districtSeason({ arrangement })));
      expect(orientation(off)).toEqual(orientation(without));
      const on = placed(districtSeason({ arrangement }));
      if (orientation(on).join() !== orientation(without).join()) turned += 1;
    }
    expect(plain.report.travel).toBeUndefined();
    expect(turned).toBeGreaterThan(0);
  });

  it('lists a school that makes every long trip when sharing is on, and not when it is off', () => {
    // Rushfennel's gym is not ticked: its home games are elsewhere, and its trips are long.
    const input = districtSeason({
      courts: districtThree
        .filter((s) => s !== RUSHFENNEL)
        .map((s) => ({ venueId: gymOf(s), court: 'Court 1' })),
    });
    const result = placed(input);
    expect(result.unplaced).toEqual([]);
    const rush = travelOf(result).teams.find((t) => t.teamId === RUSHFENNEL);
    expect(rush?.longPairings).toBeGreaterThanOrEqual(2);
    const listed = travelOf(result).issues.filter((i) => i.rule === 'share-long-trips-fairly');
    expect(listed.length > 0).toBe(rush?.longTripsAway === rush?.longPairings);
    const off = placed({ ...input, travel: districtTravel({ shareLongTripsFairly: false }) });
    expect(travelOf(off).issues.filter((i) => i.rule === 'share-long-trips-fairly')).toEqual([]);
  });

  it('keeps long trips on school nights when the rule is off, and lists none', () => {
    const result = placed(
      districtSeason({
        playingDays: [TUESDAY],
        travel: districtTravel({ noLongTripsOnSchoolNights: false }),
      }),
    );
    expect(travelOf(result)).toMatchObject({ longTrips: 3, longTripsOnSchoolNights: 0 });
    expect(travelOf(result).issues).toEqual([]);
  });

  it('offers no gym with the switch off, or with fewer than two venues that have places', () => {
    const off = placed(districtSeason({ travel: districtTravel({ offerGymInBetween: false }) }));
    expect(travelOf(off).offers).toEqual([]);
    const one = placed(
      districtSeason({
        travel: districtTravel({
          venues: districtThree.map((s) => ({
            venueId: gymOf(s),
            point: s === PEBBLEWICK ? (points.get(s) ?? null) : null,
          })),
        }),
      }),
    );
    expect(travelOf(one).offers).toEqual([]);
  });

  it('leaves a school with no place out of every mile figure', () => {
    const travel = districtTravel();
    const result = placed(
      districtSeason({
        travel: {
          ...travel,
          teams: travel.teams.map((t) => (t.teamId === RUSHFENNEL ? { ...t, point: null } : t)),
          venues: travel.venues.map((v) =>
            v.venueId === gymOf(RUSHFENNEL) ? { ...v, point: null } : v,
          ),
        },
      }),
    );
    const report = travelOf(result);
    expect(report.teams.find((t) => t.teamId === RUSHFENNEL)).toEqual({
      teamId: RUSHFENNEL,
      placed: false,
      longTripsAway: 0,
      longPairings: 0,
      seasonMiles: 0,
    });
    expect(report.longTrips).toBe(0);
  });

  it('asks the estimator once, for every pair of places', () => {
    const asked: number[] = [];
    placed(
      districtSeason({
        travel: districtTravel({
          estimator: {
            estimate: (pairs) => {
              asked.push(pairs.length);
              return straightLineEstimator.estimate(pairs);
            },
          },
        }),
      }),
    );
    // Six schools, their gyms at the same six points: 15 pairs.
    expect(asked).toEqual([15]);
  });
});

/** A made-up season with travel from a seed: 2 to 12 teams, any rules, days, slots and courts. */
function randomSeason(seed: number): PlacementInput {
  const random = randomFrom(seed);
  const count = 2 + random.int(11);
  const divisions = Math.min(random.int(3), Math.floor(count / 2));
  const teams: PairingTeam[] = Array.from({ length: count }, (_, i) => ({
    id: `team-${i + 1}`,
    divisionId: divisions === 0 ? null : `division-${(i % divisions) + 1}`,
  }));
  const rules: FairnessRules = {
    noTeamTwiceInOneDay: random.chance(),
    spreadEarlyAndLateSlots: random.chance(),
    balanceHomeAndAway: random.chance(),
    avoidSameMatchupTwoWeeksRunning: random.chance(),
    keepGamesWithinDivision: divisions > 0 && random.chance(),
  };
  const day = (n: number): string => new Date(Date.UTC(2026, 8, 1 + n)).toISOString().slice(0, 10);
  const venues = ['v1', 'v2', 'v3', 'v4'].slice(0, 1 + random.int(4));
  const courts = venues.flatMap((venueId) =>
    Array.from({ length: 1 + random.int(2) }, (_, i) => ({ venueId, court: `Court ${i + 1}` })),
  );
  const length = 20 + random.int(200);
  const point = (): { lat: number; lon: number } => ({
    lat: 31 + random.int(100) / 100,
    lon: -97 + random.int(100) / 100,
  });
  const travel: PlacementTravel = {
    teams: teams.map((t) => ({
      teamId: t.id,
      point: random.int(5) === 0 ? null : point(),
      homeVenueId: random.chance() ? (venues[random.int(venues.length + 1)] ?? 'v9') : null,
    })),
    venues: [...venues, 'v9'].map((venueId) => ({
      venueId,
      point: random.chance() ? point() : null,
    })),
    longTripMiles: 10 + random.int(40),
    shareLongTripsFairly: random.chance(),
    noLongTripsOnSchoolNights: random.chance(),
    schoolNights: [random.int(7), random.int(7)],
    offerGymInBetween: random.chance(),
    estimator: straightLineEstimator,
  };
  return {
    teams,
    timesEachPair: 1 + random.int(3),
    rules,
    firstDate: day(0),
    lastDate: day(length),
    playingDays: [...new Set([random.int(7), random.int(7), random.int(7)])],
    times: ['17:00', '18:00', '19:00', '20:00'].slice(0, 1 + random.int(4)),
    courts,
    skipDates: Array.from({ length: random.int(6) }, () => day(random.int(length))),
    unavailableDates: Array.from({ length: random.int(8) }, () => ({
      teamId: `team-${1 + random.int(count)}`,
      date: day(random.int(length)),
    })),
    arrangement: random.int(4),
    travel,
  };
}

const pairKey = (g: Pairing): string => [g.homeTeamId, g.awayTeamId].sort().join('|');
const meetings = (games: readonly Pairing[]): Map<string, number> => {
  const out = new Map<string, number>();
  for (const g of games) out.set(pairKey(g), (out.get(pairKey(g)) ?? 0) + 1);
  return out;
};
const strict = new Set<string>(strictRules);

describe('travel in the schedule maker, generated inputs (T-182)', () => {
  it('never leaves a game unplaced that the same season without travel places', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const input = randomSeason(seed);
      const context = `seed ${seed}`;
      const withTravel = placed(input);
      const without = placed(withoutTravel(input));
      expect(withTravel.unplaced.length, context).toBeLessThanOrEqual(without.unplaced.length);
      // Every game of the pairings is placed or listed, none lost and none made up.
      expect(meetings([...withTravel.games, ...withTravel.unplaced]), context).toEqual(
        meetings([...without.games, ...without.unplaced]),
      );
      for (const issue of withTravel.report.issues) {
        expect(strict.has(issue.rule), `${context}: ${JSON.stringify(issue)}`).toBe(false);
      }
      expect(findClashes(withTravel.games, input.skipDates ?? []), context).toEqual([]);
      expectHomeGymListed(input, withTravel.games, withTravel, context);
      expect(placeSchedule(input), context).toEqual(withTravel);
    }
  });

  it('keeps locked games exactly when generating again with travel', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const input = randomSeason(seed);
      const first = placed(input);
      const random = randomFrom(seed + 1000);
      const lockedGameIds = first.games.filter(() => random.int(3) === 0).map((g) => g.id);
      const again = placed({
        ...input,
        arrangement: (input.arrangement ?? 0) + 1,
        current: { rounds: first.rounds, games: first.games },
        lockedGameIds,
      });
      const kept = new Map(again.games.map((g) => [g.id, g]));
      for (const id of lockedGameIds) {
        expect(kept.get(id), `seed ${seed}`).toEqual(first.games.find((g) => g.id === id));
      }
      expect(findClashes(again.games, input.skipDates ?? []), `seed ${seed}`).toEqual([]);
    }
  });
});

/** A home game away from its team's ticked home gym is always listed, and only then. */
function expectHomeGymListed(
  input: PlacementInput,
  games: readonly ScheduleGame[],
  result: Placed,
  context: string,
): void {
  const ticked = new Set(input.courts.map((c) => c.venueId));
  const gym = new Map(
    (input.travel?.teams ?? []).flatMap((t) =>
      t.homeVenueId !== null && ticked.has(t.homeVenueId) ? [[t.teamId, t.homeVenueId]] : [],
    ),
  );
  const expected = games
    .filter((g) => gym.has(g.homeTeamId) && g.venueId !== gym.get(g.homeTeamId))
    .map((g) => g.id)
    .sort();
  const listed = travelOf(result)
    .issues.flatMap((i) => (i.rule === 'home-game-at-home-gym' ? [i.gameId] : []))
    .sort();
  expect(listed, context).toEqual(expected);
}
