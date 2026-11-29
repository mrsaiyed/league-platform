// scripts/restore-league.mjs itself, run as a separate program, on a made-up PGlite folder
// (T-201): without --apply it names the league and when it was deleted and restores
// nothing; with --apply it restores it and says what it queued again (T-626); it refuses
// a league deleted more than 30 days ago, and one that is not deleted.
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { planNewLeague } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, pgliteDriver } from '../migrations/index.ts';
import { openLeagueMakingTarget } from './league-making-target.ts';
import { makeLeague } from './make-league.ts';

const repository = fileURLToPath(new URL('../../../../', import.meta.url));
const script = path.join(repository, 'scripts', 'restore-league.mjs');

let root: string;
let folder: string;

/** Makes a league in the folder as the tool does; `use` then changes it as given. */
async function madeInFolder(slug: string, use?: (db: PGlite, leagueId: string) => Promise<void>) {
  const db = new PGlite(folder);
  try {
    const opened = await openLeagueMakingTarget({ kind: 'pglite', pglite: db });
    if (!opened.ok) throw new Error(JSON.stringify(opened.problem));
    const planned = planNewLeague({
      name: 'Made-up Hoops',
      shortName: slug,
      sport: 'basketball',
      whoPlays: 'adults',
      city: 'Springfield',
      timeZone: 'America/Chicago',
      contactEmail: 'hello@example.test',
      ownerEmail: `${slug}.owner@example.test`,
      seasonName: 'Fall 2026',
      staffEmail: 'script.staff@example.test',
    });
    if (!planned.ok) throw new Error(JSON.stringify(planned.problems));
    const outcome = await makeLeague(opened.target, planned.plan);
    if (!outcome.ok) throw new Error(JSON.stringify(outcome));
    if (use !== undefined) await use(db, outcome.made.leagueId);
    await opened.target.close();
  } finally {
    await db.close();
  }
}

/** Marks the league deleted `days` ago, as its owner's Delete does. */
const deletedDaysAgo = (days: number) => async (db: PGlite, leagueId: string) => {
  await db.query(
    `update leagues set deleted_at = now() - make_interval(days => $2),
       deleted_by_account_id = owner_account_id where id = $1`,
    [leagueId, days],
  );
};

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'restore-league-script-test-'));
  folder = path.join(root, 'db');
  const db = new PGlite(folder);
  try {
    const run = await applyMigrations(pgliteDriver(db));
    if (!run.ok) throw new Error(run.error.message);
  } finally {
    await db.close();
  }
  await madeInFolder('made-up-deleted', deletedDaysAgo(2));
  await madeInFolder('made-up-too-late', deletedDaysAgo(31));
  await madeInFolder('made-up-live');
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

type Ran = { code: number | null; stdout: string; stderr: string };

/** Runs the script with `args`, `input` piped in: stdin is not a terminal. */
function runScript(args: readonly string[], input: string, envFile?: string): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const node = ['--disable-warning=ExperimentalWarning'];
    if (envFile !== undefined) node.push(`--env-file=${envFile}`);
    const child = spawn(process.execPath, [...node, script, ...args], {
      cwd: repository,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}

const every = (slug: string) => [
  '--short-name',
  slug,
  '--as',
  'script.staff@example.test',
  '--db',
  folder,
];

async function deletedIn(): Promise<string[]> {
  const db = new PGlite(folder);
  try {
    return (
      await db.query<{ slug: string }>(
        'select slug from leagues where deleted_at is not null order by slug',
      )
    ).rows.map((r) => r.slug);
  } finally {
    await db.close();
  }
}

describe('node scripts/restore-league.mjs', () => {
  it('without --apply names the league and when it was deleted, and restores nothing', async () => {
    const ran = await runScript(every('made-up-deleted'), '');
    expect(ran.stderr).toBe('');
    expect(ran.code).toBe(0);
    expect(ran.stdout).toContain('League: Made-up Hoops (made-up-deleted)');
    expect(ran.stdout).toMatch(/Deleted by its owner on \d{4}-\d{2}-\d{2}T/);
    expect(ran.stdout).toContain('nothing was restored');
    expect(await deletedIn()).toEqual(['made-up-deleted', 'made-up-too-late']);
  });

  it('refuses a league deleted more than 30 days ago, and one that is not deleted', async () => {
    const late = await runScript([...every('made-up-too-late'), '--apply'], '');
    expect(late.code).toBe(1);
    expect(late.stderr).toContain('more than 30 days ago: too late to restore it');
    const live = await runScript([...every('made-up-live'), '--apply'], '');
    expect(live.code).toBe(1);
    expect(live.stderr).toContain('is not deleted: there is nothing to restore');
    const none = await runScript(every('made-up-nothing'), '');
    expect(none.stderr).toContain('No league has the short name made-up-nothing');
    expect(await deletedIn()).toEqual(['made-up-deleted', 'made-up-too-late']);
  });

  it('with --apply restores it and says what it queued again', async () => {
    const ran = await runScript([...every('made-up-deleted'), '--apply'], '');
    expect(ran.stderr).toBe('');
    expect(ran.code).toBe(0);
    expect(ran.stdout).toContain('Restored: Made-up Hoops (made-up-deleted), deleted on');
    expect(ran.stdout).toContain('Queued again: cache.clear, 1');
    expect(ran.stdout).toContain('bin.empty: nothing to redo');
    expect(await deletedIn()).toEqual(['made-up-too-late']);
  });
});
