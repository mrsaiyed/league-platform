// The made-up schools (step 2.354, part 2): each current season gains that many teams, each
// in a school of its own with no place yet, made through the product's commands.
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations } from '../migrations/apply-migrations.ts';
import { pgliteDriver } from '../migrations/pglite-driver.ts';
import { seedLeaguesInto } from './seed-leagues.ts';
import { addSeedSchools } from './seed-schools.ts';

describe('made-up schools (LOCAL_SCHOOLS)', () => {
  const pglite = new PGlite();
  beforeAll(async () => {
    const run = await applyMigrations(pgliteDriver(pglite));
    if (!run.ok) throw new Error(run.error.code);
    await seedLeaguesInto(pglite);
  }, 120_000);
  afterAll(() => pglite.close());

  it('refuses a count outside 1 to 60', async () => {
    await expect(addSeedSchools(pglite, 0)).rejects.toThrow('1 to 60');
    await expect(addSeedSchools(pglite, 61)).rejects.toThrow('1 to 60');
  });

  it('gives each current season that many schools, its own teams first, none left out, no place', async () => {
    await addSeedSchools(pglite, 24);
    const { rows } = await pglite.query<{ season_id: string; schools: number; placed: number }>(
      `select teams.season_id, count(distinct clubs.id)::int as schools,
              count(clubs.place_text)::int as placed
       from clubs join teams on teams.club_id = clubs.id and teams.league_id = clubs.league_id
       where clubs.slug like 'made-up-school-%' and teams.deleted_at is null
       group by teams.season_id order by teams.season_id`,
    );
    const current = await pglite.query<{ id: string; own: number; lone: number }>(
      `select seasons.id,
              (select count(*)::int from teams where teams.season_id = seasons.id
                 and teams.deleted_at is null and teams.name not like 'Made-up School %') as own,
              (select count(*)::int from teams where teams.season_id = seasons.id
                 and teams.deleted_at is null and teams.club_id is null) as lone
       from seasons join leagues on leagues.id = seasons.league_id
       where seasons.is_current and seasons.deleted_at is null and leagues.deleted_at is null
       order by seasons.id`,
    );
    expect(current.rows.length).toBeGreaterThan(0);
    // The seed's own teams are in the made-up schools: at least one season has some.
    expect(current.rows.some((season) => season.own > 0)).toBe(true);
    expect(current.rows.map((season) => season.lone)).toEqual(current.rows.map(() => 0));
    expect(rows).toEqual(
      current.rows.map((season) => ({ season_id: season.id, schools: 24, placed: 0 })),
    );
  });
});
