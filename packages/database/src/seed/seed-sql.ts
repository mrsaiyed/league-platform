// What the schema tests and the two-league seed (two-leagues-seed.ts) share, without vitest, so a script run by
// Node (npm run check:real-database, step 2.208) can seed with them too.
/** What a seed statement runs on: a PGlite, one of its transactions, or a PostgreSQL session. */
export type Sql = {
  query<Row>(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
};

/**
 * What a seed opens its transactions on: PGlite itself, or the tables' owner's session on a
 * real PostgreSQL (the isolation harness's door, two-leagues.test-helper.ts; T-685).
 */
export type SeedSession = Sql & {
  exec(sql: string): Promise<unknown>;
  transaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T>;
};

export async function one<Row>(db: Sql, sql: string, params: unknown[] = []): Promise<Row> {
  const { rows } = await db.query<Row>(sql, params);
  const row = rows[0];
  if (row === undefined) throw new Error(`no row from: ${sql}`);
  return row;
}

let counter = 0;
let runWord = '';
/** A name nobody else in this test run has, such as `north-7`. */
export const unique = (prefix: string) =>
  runWord === '' ? `${prefix}-${++counter}` : `${prefix}-${runWord}-${++counter}`;

/**
 * Puts `word` (lowercase letters and digits) into every later `unique` name, such as
 * `north-k3f97`: on a server that keeps what earlier runs and other files seeded, the
 * names still clash with none (the door, T-685). PGlite never calls it.
 */
export function setUniqueRunWord(word: string): void {
  if (!/^[a-z0-9]*$/.test(word)) throw new Error(`not a run word: ${word}`);
  runWord = word;
}
