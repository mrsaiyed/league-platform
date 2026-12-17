// The demo league's schools as the seed leaves them (step 2.361): loads it into a database in
// memory and reads each school's district and point back, in the played (current) season. For tests of the apps, which wire
// the travel estimator (packages/providers) that the database never imports.
import { PGlite } from '@electric-sql/pglite';
import { applyMigrations, pgliteDriver } from '../migrations/index.ts';
import { demoLeague } from './demo-league-data.ts';
import { seedDemoLeagueInto } from './seed-demo-league.ts';

export type SeededSchoolPlace = {
  readonly name: string;
  readonly district: string;
  readonly lat: number;
  readonly lon: number;
};

/** Seeds the demo league in memory and reads every school's district and made-up point. */
export async function seededDemoPlaces(): Promise<SeededSchoolPlace[]> {
  const pglite = new PGlite();
  try {
    const run = await applyMigrations(pgliteDriver(pglite));
    if (!run.ok) throw new Error(`migrations failed: ${run.error.code}`);
    await seedDemoLeagueInto(pglite);
    const { rows } = await pglite.query<{
      name: string;
      district: string;
      lat: string;
      lon: string;
    }>(
      `select t.name, d.name as district, c.place_lat::text as lat, c.place_lon::text as lon
       from teams t
         join clubs c on c.league_id = t.league_id and c.id = t.club_id
         join divisions d on d.league_id = t.league_id and d.id = t.division_id
         join leagues l on l.id = t.league_id
         join seasons s on s.league_id = t.league_id and s.id = t.season_id
       where l.slug = $1 and t.deleted_at is null and s.is_current
       order by t.name`,
      [demoLeague.slug],
    );
    return rows.map((r) => ({ ...r, lat: Number(r.lat), lon: Number(r.lon) }));
  } finally {
    await pglite.close();
  }
}
