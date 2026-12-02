// Every time zone "Start a league" offers (core's allTimeZones, step 2.289 fix 1) is one
// the database knows (pg_timezone_names), since queries read leagues.time_zone with
// `at time zone`.
import type { PGlite } from '@electric-sql/pglite';
import { allTimeZones } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema } from './schema.test-helper.ts';

let pglite: PGlite;
beforeAll(async () => {
  pglite = await freshSchema();
});
afterAll(async () => {
  await pglite.close();
});

describe('the time zones offered, in the database', () => {
  it('are each a zone PostgreSQL knows by that name', async () => {
    const { rows } = await pglite.query<{ name: string }>(
      'select name from pg_timezone_names where name = any($1::text[])',
      [[...allTimeZones]],
    );
    const known = new Set(rows.map((row) => row.name));
    expect(allTimeZones.filter((zone) => !known.has(zone))).toEqual([]);
  });
});
