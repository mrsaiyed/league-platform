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

  it('gives each current season that many schools, each with one team and no place', async () => {
    await addSeedSchools(pglite, 3);
    const { rows } = await pglite.query<{ seasons: number; schools: number; placed: number }>(
      `select count(distinct teams.season_id)::int as seasons,
              count(distinct clubs.id)::int as schools,
              count(clubs.place_text)::int as placed
       from clubs join teams on teams.club_id = clubs.id and teams.league_id = clubs.league_id
       where clubs.slug like 'made-up-school-%'`,
    );
    const current = await pglite.query<{ n: number }>(
      `select count(*)::int as n from seasons join leagues on leagues.id = seasons.league_id
       where seasons.is_current and seasons.deleted_at is null and leagues.deleted_at is null`,
    );
    const seasons = current.rows[0]?.n ?? 0;
    expect(seasons).toBeGreaterThan(0);
    expect(rows[0]).toEqual({ seasons, schools: 3 * seasons, placed: 0 });
  });
});
