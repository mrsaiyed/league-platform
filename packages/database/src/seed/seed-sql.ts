// What the schema tests and the two-league seed (two-leagues-seed.ts) share, without vitest, so a script run by
// Node (npm run check:real-database, step 2.208) can seed with them too.
import type { PGlite, Transaction } from '@electric-sql/pglite';

export type Sql = PGlite | Transaction;

export async function one<Row>(db: Sql, sql: string, params: unknown[] = []): Promise<Row> {
  const { rows } = await db.query<Row>(sql, params);
  const row = rows[0];
  if (row === undefined) throw new Error(`no row from: ${sql}`);
  return row;
}

let counter = 0;
/** A name nobody else in this test run has, such as `north-7`. */
export const unique = (prefix: string) => `${prefix}-${++counter}`;
