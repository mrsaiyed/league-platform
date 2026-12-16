import { describe, expect, it } from 'vitest';
import { divisionTrips } from './division-trips.ts';
import {
  aboutMiles,
  districtIds,
  madeUpSchools,
  straightMiles,
} from './made-up-association.test-helper.ts';

const inDistrict = (id: string) => madeUpSchools.filter((school) => school.divisionId === id);

describe('divisionTrips', () => {
  it("says today's longest trips of the made-up association: about 50, 35, 45 and 75 miles", () => {
    const longest = districtIds.map((id) =>
      aboutMiles(divisionTrips(inDistrict(id), straightMiles, 30).longest!.miles),
    );
    expect(longest).toEqual([50, 35, 45, 75]);
  });

  it('names the two teams of the longest trip and counts the trips past the figure', () => {
    const trips = divisionTrips(inDistrict('district-4'), straightMiles, 30);
    expect(trips.longest).toMatchObject({ fromId: 'Vantmesa Collegiate', toId: 'Rushfennel STEM' });
    expect(trips.pastLongTrip).toBe(9);
    expect(trips.placed).toBe(6);
    expect(trips.unplacedIds).toEqual([]);
  });

  it('gives the usual trip as the average over every pair', () => {
    const a = { id: 'a', point: { lat: 0, lon: 0 } };
    const b = { id: 'b', point: { lat: 1, lon: 0 } };
    const c = { id: 'c', point: { lat: 2, lon: 0 } };
    const along = (from: { lat: number }, to: { lat: number }) => Math.abs(to.lat - from.lat) * 10;
    const trips = divisionTrips([a, b, c], along, 15);
    expect(trips.usual).toBeCloseTo((10 + 20 + 10) / 3);
    expect(trips.longest).toEqual({ fromId: 'a', toId: 'c', miles: 20 });
    expect(trips.pastLongTrip).toBe(1);
  });

  it('compares the exact figure, not the rounded one: about 30 can sit under 30', () => {
    const along = () => 29.6;
    const trips = divisionTrips(
      [
        { id: 'a', point: { lat: 0, lon: 0 } },
        { id: 'b', point: { lat: 1, lon: 0 } },
      ],
      along,
      30,
    );
    expect(aboutMiles(trips.longest!.miles)).toBe(30);
    expect(trips.pastLongTrip).toBe(0);
  });

  it('leaves out and names teams with no place; under two placed there is no trip', () => {
    const [first, second] = inDistrict('district-1');
    const trips = divisionTrips(
      [first!, { id: second!.id, point: null }, { id: 'Nowhere', point: null }],
      straightMiles,
      30,
    );
    expect(trips).toEqual({
      placed: 1,
      unplacedIds: [second!.id, 'Nowhere'],
      longest: null,
      usual: null,
      pastLongTrip: 0,
    });
  });
});
