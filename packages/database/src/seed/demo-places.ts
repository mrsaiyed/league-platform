// The made-up places of the seed's schools (step 2.361; design divisions-by-place §9, S-404,
// S-415). Every point is invented: miles east and north of an invented centre at 31.1000,
// -96.7000, written straight into the seed's rows and never looked up (T-1092). No real town,
// ZIP code or street is named (the ZIP codes are in the unassigned 00100 to 00499). The made-up town of a school is its first name word, "Rushfennel, TX".
import type { PGlite } from '@electric-sql/pglite';

export type PlacePoint = { readonly lat: number; readonly lon: number };

/** The invented centre of the made-up metro area. */
export const inventedCentre: PlacePoint = { lat: 31.1, lon: -96.7 };

/** Miles east and north of the centre, as in the design's table. */
export type MilesFromCentre = { readonly east: number; readonly north: number };

/** The point of an offset in miles: latitude = 31.1 + north / 69.0, longitude = -96.7 + east / 59.2, 4 decimals. */
export function pointOfMiles({ east, north }: MilesFromCentre): PlacePoint {
  const four = (n: number) => Math.round(n * 10000) / 10000;
  return {
    lat: four(inventedCentre.lat + north / 69.0),
    lon: four(inventedCentre.lon + east / 59.2),
  };
}

/** The 24 schools of the demo league, by the first word of their name (design section 9). */
export const demoSchoolMiles: Readonly<Record<string, MilesFromCentre>> = {
  Nettlewyn: { east: 1, north: 2 },
  Amberwick: { east: -2, north: 1 },
  Sablewynd: { east: -3, north: 14 },
  Kestrelmark: { east: 5, north: 18 },
  Dunmorrow: { east: 2, north: 5 },
  Willowquill: { east: -2, north: -30 },
  Glimmerstone: { east: -7, north: 21 },
  Hazelmoor: { east: 3, north: -1 },
  Pebblewick: { east: -4, north: -1 },
  Junipine: { east: 4, north: 3 },
  Umberfell: { east: -16, north: -5 },
  Briarquill: { east: 16, north: 4 },
  Marrowbrook: { east: 9, north: 24 },
  Cobaltine: { east: -1, north: -3 },
  Yarrowmere: { east: 22, north: -4 },
  Fernquill: { east: -22, north: 7 },
  Tamblewick: { east: 2, north: 30 },
  Ironwhistle: { east: 19, north: 11 },
  Quarrymoor: { east: 6, north: -17 },
  Lindenquay: { east: 0, north: -6 },
  Elderfen: { east: -5, north: -21 },
  Vantmesa: { east: 36, north: 8 },
  Oakmistle: { east: 10, north: -26 },
  Rushfennel: { east: -40, north: -2 },
};

/** A school to place: its gym, its teams' names are found by the gym and the school's name. */
export type SchoolToPlace = {
  readonly name: string;
  readonly shortName: string;
  readonly venueName: string;
  readonly teamName: string;
  readonly miles: MilesFromCentre;
  /** The gym's invented ZIP code (a venue's point needs one): see `madeUpZip`. */
  readonly postalCode: string;
};

/**
 * An invented ZIP code for the n-th school: "00" and three digits from 100 up. The United
 * States Postal Service assigns no code from 00001 to 00499, so none is a real place's.
 */
export const madeUpZip = (n: number): string => `00${String(100 + n).padStart(3, '0')}`;

/** The made-up town of a school: its first name word. */
export const townOf = (schoolName: string): string => `${schoolName.split(' ')[0]!}, TX`;

/**
 * An offset for the n-th school of a simulated association: the first 24 take the demo's
 * spread in the table's order; further schools are spread by a fixed rule, all invented.
 */
export function simulatedMiles(n: number): MilesFromCentre {
  const table = Object.values(demoSchoolMiles);
  const given = table[n];
  if (given !== undefined) return given;
  return { east: ((n * 13) % 61) - 30, north: ((n * 29) % 61) - 30 };
}

/**
 * Writes the schools' places straight into a league (never looked up): a school (a club)
 * with its made-up town and point, its gym's point, and each team of it put in the school
 * with the gym as its home. Safe to run again. Returns how many schools it holds placed.
 */
export async function placeSchoolsInto(
  pglite: PGlite,
  leagueId: string,
  schools: readonly SchoolToPlace[],
): Promise<number> {
  for (const school of schools) {
    const point = pointOfMiles(school.miles);
    const town = townOf(school.name);
    const found = await pglite.query<{ id: string }>(
      'select id from clubs where league_id = $1 and slug = $2 and deleted_at is null',
      [leagueId, school.shortName],
    );
    const clubId =
      found.rows[0]?.id ??
      (
        await pglite.query<{ id: string }>(
          `insert into clubs (league_id, slug, name, place_text, place_lat, place_lon)
           values ($1, $2, $3, $4, $5, $6) returning id`,
          [leagueId, school.shortName, school.name, town, point.lat, point.lon],
        )
      ).rows[0]!.id;
    await pglite.query(
      `update venues set place_lat = $3, place_lon = $4, postal_code = $5
       where league_id = $1 and name = $2 and deleted_at is null`,
      [leagueId, school.venueName, point.lat, point.lon, school.postalCode],
    );
    await pglite.query(
      `update teams set club_id = $3, place_text = $4, place_lat = $5, place_lon = $6,
         home_venue_id = (select id from venues
           where league_id = $1 and name = $7 and deleted_at is null limit 1)
       where league_id = $1 and name = $2 and deleted_at is null`,
      [leagueId, school.teamName, clubId, town, point.lat, point.lon, school.venueName],
    );
  }
  return countPlacedSchools(pglite, leagueId);
}

/**
 * The league's placed schools: a school with a point, whose gym has a point and is the
 * home of at least one of its teams. This is the seed's own check ("24 placed schools").
 */
export async function countPlacedSchools(pglite: PGlite, leagueId: string): Promise<number> {
  const { rows } = await pglite.query<{ n: number }>(
    `select count(*)::int as n from clubs c
     where c.league_id = $1 and c.deleted_at is null
       and c.place_lat is not null and c.place_text is not null
       and exists (
         select 1 from teams t join venues v
           on v.league_id = t.league_id and v.id = t.home_venue_id
         where t.league_id = c.league_id and t.club_id = c.id and t.deleted_at is null
           and v.deleted_at is null and v.place_lat is not null and v.place_lon is not null)`,
    [leagueId],
  );
  return rows[0]?.n ?? 0;
}
