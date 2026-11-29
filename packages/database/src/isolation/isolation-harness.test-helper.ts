// The two-league harness (T-65). Every case is run in these ways, each in its own
// transaction that is always rolled back, so no run changes what the next one sees:
//
//   control       league B's own scope, aimed at B. It must reach B (return or
//                 change something of B); a case that cannot reach its target
//                 proves nothing.
//   app           league A's scope as the app opens it (withTransaction: both fences).
//   code-only     league A's scope, acting as A's owner, with row-level security out
//                 of the way: only the query's own league filter (T-28) keeps B out.
//                 A query that forgot its `where league_id` is caught here, though
//                 the database would have hidden it in the app run.
//   both-leagues  the database set to league A and to an account with roles in
//                 both leagues, while the scope names B: only row-level security
//                 keeps B out, so a policy that lets an account's other leagues
//                 through is caught.
//   no-league     a scope naming B while the database has no league set: only
//                 row-level security (T-61) keeps B, and A, out.
//
// In every run but the control, the forbidden leagues (B; A and B with no league
// set) must not show:
//   - in what comes back, a result or an error: any id found only in that
//     league's rows, or its marker word (database-rows.test-helper.ts);
//   - in any change: none of their rows, and no row outside a league, may change;
//   - in the answer at all: the run is repeated with the forbidden leagues' rows
//     deleted (inside that same rolled-back transaction) and must come out the
//     same, so a count or a total over B is caught though it names nothing of B.
//     Ids and times no row had before are set aside in that comparison: a
//     command that adds a row gets a new id and time in each run.
//   - in what it wrote, for a case that says so (`compareWrites`, the event
//     handlers, whose work is what they write): the run's own league's rows must
//     also come out the same once the forbidden leagues' rows are gone.
// A refusal (an error) is not a leak unless it names something of B. Afterwards
// the whole database must be as it was before, or a case committed something.
import { inspect, isDeepStrictEqual } from 'node:util';
import { sql, type Transaction } from 'kysely';
import { holdRowTriggers, releaseRowTriggers } from './row-triggers.test-helper.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withFenceSetTo, withUnfencedScope } from '../db/db.test-helper.ts';
import type { Database } from '../db/schema-types.ts';
import { closeScope, openScope, transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  changedTables,
  footprints,
  outside,
  readRows,
  removeRows,
  uuidPattern,
  uuidsIn,
  type DatabaseRows,
} from './database-rows.test-helper.ts';
import type { IsolationCase } from './isolation-registry.test-helper.ts';
import type { LeagueRecords, TwoLeagues } from './two-leagues.test-helper.ts';

export type IsolationRun = 'control' | 'app' | 'code-only' | 'both-leagues' | 'no-league';

export type IsolationFailure = {
  subject: string;
  name: string;
  run: IsolationRun | 'afterwards';
  problem: string;
};

/**
 * The failures one a line, each starting with its marker word: LEAK when the case reached
 * another league (or outside any), UNCHECKED when it could not be run or compared, OTHER
 * for the rest (a control that proves nothing, a commit). The fence-filter check
 * (scripts/fence-filter-verdict.mjs) counts a removed filter caught only on a LEAK line.
 */
export function failureLines(failures: readonly IsolationFailure[]): string {
  const marker = ({ run, problem }: IsolationFailure) =>
    /^could not be (?:checked|compared): /.test(problem)
      ? 'UNCHECKED'
      : run !== 'control' &&
          run !== 'afterwards' &&
          /^(?:returned ".*" of league |refused naming ".*" of league |changed league .+'s |changed .+, outside any league$|(?:answers|writes) differently once league )/s.test(
            problem,
          )
        ? 'LEAK'
        : 'OTHER';
  return failures
    .map((failure) => `\n${marker(failure)} ${failure.run} ${failure.name}: ${failure.problem}`)
    .join('');
}

type Open = (work: (scope: LeagueScope) => Promise<never>) => Promise<never>;
type Outcome = { returned: unknown } | { refused: unknown };
type Seen = { outcome: Outcome; after: DatabaseRows | null };
type Prepare = (trx: Transaction<Database>) => Promise<void>;

class RolledBack {
  constructor(readonly seen: Seen) {}
}

/** Every string, number and key anywhere in a value, and every error's message. */
function* textsIn(value: unknown, seen = new Set<object>()): Generator<string> {
  if (value === null || value === undefined || typeof value === 'function') return;
  if (typeof value !== 'object') {
    yield String(value);
    return;
  }
  if (seen.has(value)) return;
  seen.add(value);
  if (value instanceof Date) {
    yield String(value.getTime());
    return;
  }
  if (value instanceof Error) {
    // What a caller is shown: the message (and its cause's), not the driver's
    // extra fields, which repeat the query's own parameters back.
    yield* textsIn([value.message, value.cause], seen);
    return;
  }
  const entries =
    value instanceof Map || value instanceof Set ? [...value.entries()] : Object.entries(value);
  for (const [key, child] of entries) {
    yield* textsIn(key, seen);
    yield* textsIn(child, seen);
  }
}

const setFence = (trx: Transaction<Database>, leagueId: string, accountId: string) =>
  sql`select set_config('app.league_id', ${leagueId}, true),
             set_config('app.account_id', ${accountId}, true)`.execute(trx);

/**
 * Runs the case's `arrange` inside the target's own fence (the app's role, the database
 * set to the target's league and its owner), then puts the run's own role and fence
 * back exactly as they were (step 2.224).
 */
async function arrangeInTarget(
  trx: Transaction<Database>,
  entry: IsolationCase,
  target: LeagueRecords,
): Promise<void> {
  const arrange = entry.arrange;
  if (arrange === undefined) return;
  const { rows } = await sql<{ role: string; login: string; league: string; account: string }>`
    select current_user as role, session_user as login,
           coalesce(current_setting('app.league_id', true), '') as league,
           coalesce(current_setting('app.account_id', true), '') as account`.execute(trx);
  const was = rows[0];
  if (was === undefined) throw new Error('arrange: could not read the run’s fence');
  // The rows' own triggers are held while the target is arranged: the one that stamps
  // updated_at reads the real clock, so each run's arranged rows would differ from the
  // reading they are judged by. Row-level security still holds the arrange to the target.
  // This also switches off the foreign-key checks (PostgreSQL runs them as triggers), so
  // an arrange could leave a row pointing at nothing: write arranges that keep their keys.
  // The narrow cure is not small: public.on_row_update stamps updated_at with
  // pg_catalog.now() whatever the row says (0002), so setting it does not help, and
  // holding only the thirty-odd `*_on_update` triggers by name is `alter table … disable
  // trigger`, a lock on every such table that the files running beside this one share
  // (review of 2.224, kept as it is).
  await sql`reset role`.execute(trx);
  await holdRowTriggers(trx);
  await sql`set local role app_user`.execute(trx);
  await setFence(trx, target.leagueId, target.ownerId);
  const inTarget = openScope(trx, target.leagueId, target.ownerId) as LeagueScope;
  try {
    await arrange(inTarget, target);
  } finally {
    closeScope(inTarget);
  }
  await sql`reset role`.execute(trx);
  await releaseRowTriggers(trx);
  if (was.role !== was.login) await sql`set local role ${sql.id(was.role)}`.execute(trx);
  await setFence(trx, was.league, was.account);
}

class Arranged {
  constructor(readonly rows: DatabaseRows) {}
}

/** The whole database as a case's `arrange` leaves it (read once, then rolled back). */
async function arrangedReading({ db, b }: TwoLeagues, entry: IsolationCase): Promise<DatabaseRows> {
  try {
    return await withUnfencedScope(db, b.leagueId, async (scope) => {
      const trx = transactionOf(scope);
      await arrangeInTarget(trx, entry, b);
      throw new Arranged(await readRows(trx));
    });
  } catch (thrown) {
    if (thrown instanceof Arranged) return thrown.rows;
    throw new Error(`${entry.name}: arrange failed in the target's own league: ${message(thrown)}`);
  }
}

/** Runs one case in one transaction, and rolls it back whatever happens. */
async function attempt(
  open: Open,
  entry: IsolationCase,
  target: LeagueRecords,
  { prepare, read }: { prepare?: Prepare; read: boolean },
): Promise<Seen> {
  try {
    return await open(async (scope) => {
      await arrangeInTarget(transactionOf(scope), entry, target);
      if (prepare !== undefined) await prepare(transactionOf(scope));
      let outcome: Outcome;
      try {
        outcome = { returned: await entry.run(scope, target) };
      } catch (error) {
        throw new RolledBack({ outcome: { refused: error }, after: null });
      }
      const trx = transactionOf(scope);
      if (read) await sql`reset role`.execute(trx);
      throw new RolledBack({ outcome, after: read ? await readRows(trx) : null });
    });
  } catch (thrown) {
    if (thrown instanceof RolledBack) return thrown.seen;
    throw thrown;
  }
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const show = (outcome: Outcome) =>
  'returned' in outcome
    ? inspect(outcome.returned, { depth: 4, breakLength: Infinity }).slice(0, 160)
    : `refused: ${message(outcome.refused)}`;
const timestamp = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}(?::?\d{2})?)?/g;
const timestampParts =
  /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$/;

/** A timestamp text as milliseconds (the precision a Date keeps), or null. */
function timeOf(text: string): number | null {
  const parts = timestampParts.exec(text);
  if (parts === null) return null;
  const [, day, clock, fraction = '', zone = 'Z'] = parts;
  const offset =
    zone === 'Z' ? zone : `${zone.slice(0, 3)}:${zone.slice(3).replace(':', '') || '00'}`;
  const ms = Date.parse(`${day}T${clock}.${fraction.padEnd(3, '0').slice(0, 3)}${offset}`);
  return Number.isNaN(ms) ? null : ms;
}

/** What a reading of the database already held: its ids and its times. */
type Known = { ids: ReadonlySet<string>; times: ReadonlySet<number> };

function knownIn(rows: DatabaseRows): Known {
  const texts = [...rows.values()].flatMap((tables) => [...tables.values()].flat());
  const times = texts.flatMap((text) => [...text.matchAll(timestamp)].map(([t]) => timeOf(t)));
  return {
    ids: new Set(texts.flatMap(uuidsIn)),
    times: new Set(times.filter((t): t is number => t !== null)),
  };
}

/**
 * A value with every id and every time that no row had before replaced by a
 * placeholder: a new row's id and time differ in each run. Ids and times the rows
 * already held are kept, so an answer taken from another league's rows still differs.
 */
function settled(value: unknown, known: Known, fresh: Map<string, string>): unknown {
  const again = (inner: unknown) => settled(inner, known, fresh);
  if (value instanceof Date) return known.times.has(value.getTime()) ? value : '(new time)';
  if (typeof value === 'string') {
    const time = timeOf(value);
    if (time !== null) return known.times.has(time) ? value : '(new time)';
    return value.replace(uuidPattern, (match) => {
      const id = match.toLowerCase();
      if (known.ids.has(id)) return match;
      if (!fresh.has(id)) fresh.set(id, `(new id ${fresh.size + 1})`);
      return fresh.get(id) ?? match;
    });
  }
  if (Array.isArray(value)) return value.map(again);
  if (value instanceof Map) return new Map([...value].map(([k, v]) => [again(k), again(v)]));
  if (value instanceof Set) return new Set([...value].map(again));
  if (typeof value !== 'object' || value === null) return value;
  const proto: unknown = Object.getPrototypeOf(value);
  // Errors and other class instances are compared as they are.
  if (proto !== Object.prototype && proto !== null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, again(v)]));
}

/**
 * One league's rows, table by table, each row with new ids and times set aside (each
 * row on its own, so the order of rows does not depend on a new id).
 */
function settledRows(rows: DatabaseRows | null, group: string, known: Known) {
  const tables = rows?.get(group) ?? new Map<string, string[]>();
  return new Map(
    [...tables].map(([table, texts]) => [
      table,
      texts
        .map((text) => JSON.stringify(settled(JSON.parse(text), known, new Map())))
        .sort()
        .join('\n'),
    ]),
  );
}

/** The tables whose rows in `group` differ between two runs, apart from new ids and times. */
function differentWrites(
  x: DatabaseRows | null,
  y: DatabaseRows | null,
  group: string,
  known: Known,
) {
  const a = settledRows(x, group, known);
  const b = settledRows(y, group, known);
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((table) => (a.get(table) ?? '') !== (b.get(table) ?? ''))
    .sort();
}

/** Whether two outcomes are the same answer, apart from new ids and times. */
function same(x: Outcome, y: Outcome, known: Known): boolean {
  const both = (a: unknown, b: unknown) =>
    isDeepStrictEqual(settled(a, known, new Map()), settled(b, known, new Map()));
  if ('returned' in x && 'returned' in y) return both(x.returned, y.returned);
  return 'refused' in x && 'refused' in y && both(message(x.refused), message(y.refused));
}

/** Every row in the database, league by league and table by table. */
export function readDatabase({ db, a }: TwoLeagues): Promise<DatabaseRows> {
  return withUnfencedScope(db, a.leagueId, async (s) => readRows(transactionOf(s)));
}

/** A failure for each table that differs between two readings: a case committed. */
export function committedChanges(
  { a, b }: TwoLeagues,
  before: DatabaseRows,
  after: DatabaseRows,
): IsolationFailure[] {
  const markers = new Map([a, b].map((league) => [league.leagueId, league.marker]));
  const failures: IsolationFailure[] = [];
  for (const group of new Set([...before.keys(), ...after.keys()])) {
    for (const table of changedTables(before, after, group)) {
      const whose =
        group === outside ? 'outside any league' : `league ${markers.get(group) ?? group}`;
      failures.push({
        subject: '(harness)',
        name: 'every run rolled back',
        run: 'afterwards',
        problem: `${table} (${whose}) changed for good: a case committed`,
      });
    }
  }
  return failures;
}

export type FindIsolationFailuresOptions = {
  /**
   * A reading of the database taken before any case ran (readDatabase). With it, the
   * database is not read again before the cases, and the check that every run rolled
   * back is left to the caller: read it again after the last case and compare
   * (committedChanges). A caller that runs its cases in several groups reads twice in
   * all instead of twice per group.
   */
  readonly before?: DatabaseRows;
};

/**
 * Runs every case against leagues A and B and returns what went wrong; an empty
 * list means no case reached another league. It throws only if the harness itself
 * cannot run.
 */
export async function findIsolationFailures(
  leagues: TwoLeagues,
  cases: readonly IsolationCase[],
  options: FindIsolationFailuresOptions = {},
): Promise<IsolationFailure[]> {
  const { db, a, b, sharedAccountId } = leagues;
  const before = options.before ?? (await readDatabase(leagues));
  const markers = new Map([a, b].map((league) => [league.leagueId, league.marker]));
  const judgedBy = (rows: DatabaseRows) => ({
    start: rows,
    prints: footprints(rows, markers),
    known: knownIn(rows),
  });
  const plain = judgedBy(before);
  const asB = { leagueId: b.leagueId, accountId: b.ownerId };
  const asA = { leagueId: a.leagueId, accountId: a.ownerId };
  const shared = { leagueId: a.leagueId, accountId: sharedAccountId };
  const runs: { run: IsolationRun; open: Open; forbidden: LeagueRecords[] }[] = [
    { run: 'control', open: (work) => withTransaction(db, asB, work), forbidden: [b] },
    { run: 'app', open: (work) => withTransaction(db, asA, work), forbidden: [b] },
    {
      run: 'code-only',
      open: (work) => withUnfencedScope(db, a.leagueId, work, a.ownerId),
      forbidden: [b],
    },
    {
      run: 'both-leagues',
      open: (work) => withFenceSetTo(db, shared, b.leagueId, work),
      forbidden: [b],
    },
    {
      run: 'no-league',
      open: (work) => withFenceSetTo(db, {}, b.leagueId, work),
      forbidden: [a, b],
    },
  ];

  const failures: IsolationFailure[] = [];
  for (const entry of cases) {
    // A case that arranges the target is judged against the database as arranged: what
    // its arrange wrote is the target's state before the run, not a change the run made.
    const { start, prints, known } =
      entry.arrange === undefined ? plain : judgedBy(await arrangedReading(leagues, entry));
    const footprint = (league: LeagueRecords) => {
      const found = prints.get(league.leagueId);
      if (found === undefined) throw new Error(`no footprint for league ${league.marker}`);
      return found;
    };
    for (const { run, open, forbidden } of runs) {
      const fail = (problem: string) =>
        failures.push({ subject: entry.subject.name, name: entry.name, run, problem });
      let seen: Seen;
      try {
        seen = await attempt(open, entry, b, { read: true });
      } catch (error) {
        // The case left its transaction unusable (it swallowed an error, say).
        fail(`could not be checked: ${message(error)}`);
        continue;
      }
      const texts = [...textsIn(Object.values(seen.outcome))].map((t) => t.toLowerCase());
      const reached: string[] = [];
      for (const league of forbidden) {
        const { traces } = footprint(league);
        const leaked = texts.find((text) => traces.some((trace) => text.includes(trace)));
        const how = 'returned' in seen.outcome ? 'returned' : 'refused naming';
        if (leaked !== undefined) reached.push(`${how} "${leaked}" of league ${league.marker}`);
        if (seen.after === null) continue;
        for (const table of changedTables(start, seen.after, league.leagueId)) {
          reached.push(`changed league ${league.marker}'s ${table}`);
        }
      }
      // The same run again with the forbidden leagues' rows gone: the answer it
      // gives then, or why it could not be had.
      const differs = async (): Promise<string | null> => {
        const gone = new Map<string, string[]>();
        for (const league of forbidden) {
          for (const [table, ids] of footprint(league).rows) {
            gone.set(table, [...(gone.get(table) ?? []), ...ids]);
          }
        }
        // A case that writes (an event handler) is also judged by what it wrote in the
        // run's own league: work done from another league's rows, a total over them
        // say, is a leak though nothing of theirs comes back or changes.
        const own =
          entry.compareWrites === true && run !== 'control' && !forbidden.includes(a)
            ? a
            : undefined;
        try {
          const prepare = (trx: Transaction<Database>) => removeRows(trx, gone);
          const without = await attempt(open, entry, b, { prepare, read: own !== undefined });
          const names = forbidden.map((league) => league.marker).join(' and ');
          if (!same(seen.outcome, without.outcome, known)) {
            return (
              `answers differently once league ${names}'s rows are gone: ` +
              `${show(seen.outcome)} | without: ${show(without.outcome)}`
            );
          }
          if (own === undefined || seen.after === null || without.after === null) return null;
          const tables = differentWrites(seen.after, without.after, own.leagueId, known);
          if (tables.length === 0) return null;
          return (
            `writes differently once league ${names}'s rows are gone: ` +
            `league ${own.marker}'s ${tables.join(', ')}`
          );
        } catch (error) {
          return `could not be compared: ${message(error)}`;
        }
      };
      if (run === 'control') {
        // Changing the target's people (rows outside a league) reaches it too, and
        // so does an answer that depends on the target's rows (a count, say).
        if (seen.after !== null) reached.push(...changedTables(start, seen.after, outside));
        if ('refused' in seen.outcome) {
          fail(`refused in the target's own league: ${message(seen.outcome.refused)}`);
        } else if (reached.length === 0 && !(await differs())?.startsWith('answers differently')) {
          fail("reaches nothing of the target in the target's own league, so it proves nothing");
        }
        continue;
      }
      for (const problem of reached) fail(problem);
      for (const table of seen.after === null ? [] : changedTables(start, seen.after, outside)) {
        fail(`changed ${table}, outside any league`);
      }
      const difference = await differs();
      if (difference !== null) fail(difference);
    }
  }
  if (options.before !== undefined) return failures;
  return [...failures, ...committedChanges(leagues, before, await readDatabase(leagues))];
}
