// Step 2.258: the source transfer and its totals check with --hosted, end to end through
// the scripts, on the throw-away PostgreSQL (scripts/real-postgres.mjs): its two logins from
// the environment only, TLS with the made-up authority's certificate checked, the league's
// short name typed (piped, which only the tests' own switch allows). A made-up export
// (made-up-hand-over.json, the reader's own test export, T-201).
//
// What it proves: a dry run changes nothing; --apply makes it through the app's own login;
// --apply again changes nothing; the totals check over the address agrees; and each refusal
// by name: a wrong answer, no answer, a published league, a league with rows of its own.
// The refusals that need no server are in tests/transfer-hosted-source.test.mjs.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PostgresDriver } from '@srleagues/database';
import { fresh, makeMadeUpLeague, ownerSession, server } from './server.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const exportFile = fileURLToPath(new URL('./made-up-hand-over.json', import.meta.url));
const scratch = mkdtempSync(path.join(root, '.local', 'transfer-hosted-'));
const handOver = path.join(scratch, 'hand_over.json');
copyFileSync(exportFile, handOver);

// MIGRATION_DATABASE_SSL is left out: unset, it means verify.
const { MIGRATION_DATABASE_SSL: _ssl, ...inherited } = process.env;
const env: NodeJS.ProcessEnv = {
  ...inherited,
  MIGRATION_DATABASE_URL: server.ownerUrl,
  PLATFORM_DATABASE_URL: server.appUrl,
  MIGRATION_DATABASE_CA: server.caFile,
  SRL_TRANSFER_TEST_SERVER: 'made-up',
  CI: '1',
};

function run(script: string, args: readonly string[], input = '') {
  const r = spawnSync(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', path.join(root, 'scripts', script), ...args],
    { cwd: root, env, input, encoding: 'utf8', timeout: 110_000 },
  );
  return { status: r.status, out: r.stdout, err: r.stderr };
}
const transfer = (slug: string, from: string, extra: readonly string[], input = '') =>
  run(
    'transfer-source-export.mjs',
    [
      '--hosted',
      '--from',
      from,
      '--league',
      slug,
      '--as',
      `owner-${slug.slice(8)}@example.test`,
      ...extra,
    ],
    input,
  );
const totals = (slug: string) =>
  run('check-source-totals.mjs', ['--hosted', '--from', handOver, '--league', slug]);

let owner: PostgresDriver;
const count = async (leagueId: string) => {
  const { rows } = await owner.query<{ n: number }>(
    `select ((select count(*) from seasons where league_id = $1)
      + (select count(*) from teams where league_id = $1)
      + (select count(*) from people where league_id = $1)
      + (select count(*) from games where league_id = $1))::int as n`,
    [leagueId],
  );
  return rows[0]?.n ?? -1;
};

beforeAll(async () => {
  owner = await ownerSession();
});
afterAll(async () => {
  await owner.close();
  rmSync(scratch, { recursive: true, force: true });
});

describe('the source transfer on a hosted database (step 2.258)', () => {
  const word = fresh();
  const slug = `made-up-${word}`;
  let leagueId = '';
  let before = 0;
  beforeAll(async () => {
    leagueId = await makeMadeUpLeague(word);
    before = await count(leagueId);
  });

  it('a dry run shows where and what it would make, and changes nothing', async () => {
    const r = transfer(slug, handOver, []);
    expect(r.err).toBe('');
    expect(r.status).toBe(0);
    expect(r.out).toContain(`League: ${slug}`);
    expect(r.out).toMatch(/Database: the database \S+ on localhost:\d+/);
    expect(r.out).not.toContain(server.ownerUrl);
    expect(await count(leagueId)).toBe(before);
  });

  it('--apply with a wrong answer, or none, changes nothing', async () => {
    const wrong = transfer(slug, handOver, ['--apply'], 'yes\n');
    expect(wrong.status).toBe(1);
    expect(wrong.out).toContain('Nothing was changed: the answer was not the league short name.');
    const none = transfer(slug, handOver, ['--apply'], '');
    expect(none.status).toBe(1);
    expect(none.out).toContain('Nothing was changed: no answer was given.');
    expect(await count(leagueId)).toBe(before);
  });

  it('--apply with the short name typed makes it; again changes nothing; the totals agree', async () => {
    const first = transfer(slug, handOver, ['--apply'], `${slug}\n`);
    expect(first.err).toBe('');
    expect(first.status).toBe(0);
    const made = await count(leagueId);
    expect(made).toBeGreaterThan(before);
    const { rows } = await owner.query<{ n: number }>(
      `select count(*)::int as n from games where league_id = $1 and status = 'final'`,
      [leagueId],
    );
    expect(rows[0]?.n).toBeGreaterThan(0);

    const again = transfer(slug, handOver, ['--apply'], `${slug}\n`);
    expect(again.status).toBe(0);
    expect(await count(leagueId)).toBe(made);
    expect(again.out).not.toBe(first.out);

    const check = totals(slug);
    expect(check.err).toBe('');
    expect(check.status).toBe(0);
    expect(check.out).toMatch(/Database: the database \S+ on localhost:\d+/);
  });

  it('refuses a league with rows the transfer did not make (another export)', async () => {
    // The same export with one team's id changed: the first team is now the league's own.
    const other = path.join(scratch, 'other.json');
    const text = readFileSync(handOver, 'utf8');
    const teamId = '00000000-0000-4000-8000-000000000011';
    expect(text).toContain(teamId);
    writeFileSync(other, text.replaceAll(teamId, '00000000-0000-4000-8000-000000000099'));
    const made = await count(leagueId);
    const r = transfer(slug, other, ['--apply'], `${slug}\n`);
    expect(r.status).toBe(1);
    expect(r.err).toContain('That league already has teams, divisions, people or a season in use');
    expect(await count(leagueId)).toBe(made);
  });

  it('refuses a published league', async () => {
    const otherWord = fresh();
    const otherSlug = `made-up-${otherWord}`;
    const otherId = await makeMadeUpLeague(otherWord);
    await owner.query(`update leagues set status = 'live' where id = $1`, [otherId]);
    const was = await count(otherId);
    const r = transfer(otherSlug, handOver, ['--apply'], `${otherSlug}\n`);
    expect(r.status).toBe(1);
    expect(r.err).toContain('That league is published');
    expect(await count(otherId)).toBe(was);
  });
});
