// `npm run check:real-database` (step 2.208) on the throw-away PostgreSQL: every case
// passes, and each planted fault fails the cases that match it, by name, and no other.
// (a) the fence off on one table (its row-level security disabled by the tables' owner,
// put back whatever happens); (b) the pool's league setting made to last the whole
// connection, so it leaks into the next transaction. The known gaps are the shared list
// (T-642); a run as on a hosted database opens no owner and commits nothing (T-643); a
// local run removes all it committed. A run stopped half-way (T-644): Ctrl-C removes what it
// committed; a run killed outright leaves it, and the next run names it and removes it first.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { PostgresDriver } from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { switchFence } from '../../packages/database/src/real-postgres/real-postgres.test-helper.ts';
import {
  leftoverPrefix,
  runCases,
  type CheckTarget,
} from '../../scripts/check-real-database-cases.mjs';
import { knownGaps as gapList } from '../../scripts/check-real-database-gaps.mjs';
import { ca, fresh, ownerSession, server } from './server.ts';

const target: CheckTarget = {
  kind: 'local',
  place: 'the throw-away PostgreSQL',
  owner: { url: server.ownerUrl, ca },
  app: { url: server.appUrl, ca },
};

// Failing cases other than the known gaps seen exactly as today.
const failing = async (plant?: { leakingPool?: boolean }) =>
  (await runCases(plant === undefined ? { target } : { target, plant }))
    .filter((result) => !result.pass && result.knownGap !== true)
    .map((result) => result.name);

// Today's known gaps (T-642): the data audit's D-L8, until step 2.230 (D-L1 closed by 2.231).
const knownGaps = gapList.map((gap) => gap.name);

/** What the owner sees of every league and account, to show a run left nothing. */
const census = async () =>
  (
    await owner.query(
      `select (select count(*)::int from public.leagues) as leagues,
         (select count(*)::int from public.accounts) as accounts,
         (select count(*)::int from public.people) as people`,
    )
  ).rows[0];

/** The leagues and accounts whose texts carry `marker`. */
const committedWith = async (marker: string) =>
  (
    await owner.query<{ n: number }>(
      `select (select count(*)::int from public.leagues where slug like $1)
         + (select count(*)::int from public.accounts where email like $1) as n`,
      [`%${marker}%`],
    )
  ).rows[0]?.n;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const casesFile = pathToFileURL(path.join(root, 'scripts/check-real-database-cases.mjs')).href;

/** A run in a process of its own, as the script makes it: stoppable by a signal. */
function runApart(word: string) {
  const code = [
    `import { removeOnStop, runCases } from ${JSON.stringify(casesFile)};`,
    'const target = JSON.parse(process.env.CHECK_TARGET);',
    'removeOnStop({ target, word: process.env.CHECK_WORD });',
    "await runCases({ target, word: process.env.CHECK_WORD, onResult: (r) => console.log('CASE ' + r.name) });",
  ].join('\n');
  const child = spawn(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', code],
    {
      cwd: root,
      env: { ...process.env, CHECK_TARGET: JSON.stringify(target), CHECK_WORD: word },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let out = '';
  child.stdout.on('data', (chunk) => (out += String(chunk)));
  child.stderr.on('data', (chunk) => (out += String(chunk)));
  const exited = new Promise<{ code: number | null; signal: string | null }>((resolve) =>
    child.on('exit', (code, signal) => resolve({ code, signal })),
  );
  /** Waits, 90 s at most, until the run has printed `text`. */
  const until = (text: string, limit = 90_000) =>
    new Promise<void>((resolve, reject) => {
      const started = Date.now();
      const look = setInterval(() => {
        if (out.includes(text)) {
          clearInterval(look);
          resolve();
        } else if (Date.now() - started > limit || child.exitCode !== null) {
          clearInterval(look);
          reject(new Error(`no "${text}" printed: ${out.slice(-600)}`));
        }
      }, 100);
    });
  const end = () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  };
  return { child, exited, until, end, output: () => out };
}

let owner: PostgresDriver;
beforeAll(async () => {
  owner = await ownerSession();
});
afterAll(() => owner.close());

describe('the database checks, as a script', () => {
  it('every case passes but the known gaps, as today; the run leaves nothing committed', async () => {
    const before = await census();
    const printed: string[] = [];
    const results = await runCases({ target, onResult: (result) => printed.push(result.name) });
    expect(await census()).toEqual(before);
    expect(printed).toEqual(results.map((result) => result.name));
    const failed = results.filter((result) => !result.pass);
    expect(failed.map((result) => result.name)).toEqual(knownGaps);
    expect(failed.every((result) => result.knownGap === true)).toBe(true);
    expect(knownGaps).toHaveLength(4);
    expect(results.at(-1)?.name).toBe('everything-this-run-committed-is-removed-at-the-end');
    const names = results.map((result) => result.name);
    for (const table of ['leagues', 'teams', 'people', 'sites', 'site_releases'])
      expect(names).toContain(`fence-holds-on-${table}`);
    expect(names).toContain('no-league-carried-to-the-next-transaction-or-a-bare-query');
  });

  it('with the fence off on teams, the cases that read teams fail by name, and no other', async () => {
    await switchFence(owner, 'teams', 'off');
    try {
      expect(await failing()).toEqual([
        'no-league-set-reads-no-row-of-any-league-table',
        'fence-holds-on-teams',
        'insert-naming-another-league-refused',
      ]);
    } finally {
      await switchFence(owner, 'teams', 'on');
    }
    expect(await failing()).toEqual([]);
  });

  it('with a pool that leaks its league setting, the carry-over case fails by name, and no other', async () => {
    expect(await failing({ leakingPool: true })).toEqual([
      '50-requests-through-a-pool-each-see-their-own-league-and-names',
      'no-league-carried-to-the-next-transaction-or-a-bare-query',
    ]);
  });

  it('as on a hosted database: the app login only, the hostedSafe cases only, nothing committed', async () => {
    const before = await census();
    const results = await runCases({ target: { kind: 'hosted', place: 'x', app: target.app } });
    expect(await census()).toEqual(before);
    const ran = results.filter((result) => result.notRun !== true);
    expect(ran.length).toBeGreaterThan(5);
    expect(ran.filter((result) => !result.pass).map((result) => result.name)).toEqual([]);
    for (const name of knownGaps)
      expect(results.find((result) => result.name === name)).toMatchObject({ notRun: true });
    expect(results.find((result) => result.name === 'fence-holds-on-teams')).toMatchObject({
      notRun: true,
    });
  });

  it('stopped with Ctrl-C half-way, a run removes what it committed and says so (T-644)', async () => {
    const before = await census();
    const word = fresh();
    const run = runApart(word);
    try {
      // The committed world is there once a fence case has run.
      await run.until('CASE fence-holds-on-');
      expect(await committedWith(leftoverPrefix + word)).toBeGreaterThan(0);
      run.child.kill('SIGINT');
      expect(await run.exited).toEqual({ code: 130, signal: null });
    } finally {
      run.end();
    }
    expect(run.output()).toContain('Stopped (SIGINT): removing what this run committed.');
    expect(run.output()).toContain('Removed all this run had committed.');
    expect(await committedWith(leftoverPrefix + word)).toBe(0);
    expect(await census()).toEqual(before);
  }, 180_000);

  it('killed outright, a run leaves its rows; the next names them in one line and removes them first (T-644)', async () => {
    const before = await census();
    const word = fresh();
    const run = runApart(word);
    try {
      await run.until('CASE fence-holds-on-');
      run.child.kill('SIGKILL');
      expect(await run.exited).toEqual({ code: null, signal: 'SIGKILL' });
    } finally {
      run.end();
    }
    expect(await committedWith(leftoverPrefix + word)).toBeGreaterThan(2);
    const notes: string[] = [];
    const results = await runCases({ target, onNote: (line) => notes.push(line) });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(
      /^Left by an earlier run that was stopped: [1-9]\d* leagues, [1-9]\d* accounts, \d+ profiles; removed first\.$/,
    );
    expect(await committedWith(leftoverPrefix)).toBe(0);
    expect(await census()).toEqual(before);
    expect(results.at(-1)).toMatchObject({
      name: 'everything-this-run-committed-is-removed-at-the-end',
      pass: true,
    });
  }, 300_000);
});
