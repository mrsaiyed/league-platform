// Step 2.271 part 2 (T-883): league:structure and transfer:tracker with --hosted, through the
// scripts, on the throw-away PostgreSQL (scripts/real-postgres.mjs), as transfer-hosted.test.ts
// does for transfer:source: the two logins from the environment only, TLS with the made-up
// authority's certificate checked, the league's short name typed (piped, which only the
// tests' own switch allows). A made-up structure file (T-201).
//
// What it proves: league:structure's dry run changes nothing; --apply with a wrong answer or
// none changes nothing; --apply shows the plan and the league before the question, makes
// the districts and schools through the app's login, and again makes nothing; the league
// next to it is untouched. transfer:tracker finds the league, season and account on the
// hosted database and refuses by name what is not there; its whole run with a backup is
// proved on PGlite (association-demo.test.ts) and NOT here.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PostgresDriver } from '@srleagues/database';
import { fresh, makeMadeUpLeague, ownerSession, server } from './server.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const scratch = mkdtempSync(path.join(tmpdir(), 'structure-hosted-'));
const structureFile = path.join(scratch, 'structure.json');
writeFileSync(
  structureFile,
  JSON.stringify({
    districts: [
      { name: 'North District', schools: ['Made-up Prep', 'Made-up Academy'] },
      { name: 'South District', schools: ['Made-up High'] },
    ],
  }),
);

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
const structure = (word: string, extra: readonly string[], input = '') =>
  run(
    'load-league-structure.mjs',
    [
      '--hosted',
      '--from',
      structureFile,
      '--league',
      `made-up-${word}`,
      '--as',
      `owner-${word}@example.test`,
      ...extra,
    ],
    input,
  );

let owner: PostgresDriver;
const counts = async (leagueId: string) => {
  const { rows } = await owner.query<{ divisions: number; teams: number }>(
    `select (select count(*) from divisions where league_id = $1 and deleted_at is null)::int as divisions,
      (select count(*) from teams where league_id = $1 and deleted_at is null)::int as teams`,
    [leagueId],
  );
  return rows[0];
};

beforeAll(async () => {
  owner = await ownerSession();
});
afterAll(async () => {
  await owner.close();
  rmSync(scratch, { recursive: true, force: true });
});

describe('league:structure on a hosted database (step 2.271 part 2)', () => {
  const word = fresh();
  const slug = `made-up-${word}`;
  let leagueId = '';
  beforeAll(async () => {
    leagueId = await makeMadeUpLeague(word);
  });

  it('a dry run shows where and what it would make, and changes nothing', async () => {
    const r = structure(word, []);
    expect(r.err).toBe('');
    expect(r.status).toBe(0);
    expect(r.out).toContain(`League: ${slug}`);
    expect(r.out).toMatch(/Database: the database \S+ on localhost:\d+/);
    expect(r.out).toContain('District North District: would make.');
    expect(r.out).not.toContain(server.ownerUrl);
    expect(await counts(leagueId)).toEqual({ divisions: 0, teams: 0 });
  });

  it('--apply with a wrong answer, or none, changes nothing', async () => {
    const wrong = structure(word, ['--apply'], 'yes\n');
    expect(wrong.status).toBe(1);
    expect(wrong.out).toContain('Nothing was changed: the answer was not the league short name.');
    const none = structure(word, ['--apply'], '');
    expect(none.status).toBe(1);
    expect(none.out).toContain('Nothing was changed: no answer was given.');
    expect(await counts(leagueId)).toEqual({ divisions: 0, teams: 0 });
  });

  it('--apply shows the plan and the league, then asks; it makes them; again makes nothing; the league next to it is untouched', async () => {
    const bystander = await makeMadeUpLeague(fresh());
    const first = structure(word, ['--apply'], `${slug}\n`);
    expect(first.err).toBe('');
    expect(first.status).toBe(0);
    const heading = first.out.indexOf('What --apply will make');
    const planned = first.out.indexOf('  District South District: would make.');
    const inDatabase = first.out.indexOf(
      `The league in that database: Made-up ${word} League, short name ${slug}, unpublished (a draft).`,
    );
    const asked = first.out.indexOf('To go ahead, type the league short name');
    expect(heading).toBeGreaterThan(0);
    expect(planned).toBeGreaterThan(heading);
    expect(inDatabase).toBeGreaterThan(planned);
    expect(asked).toBeGreaterThan(inDatabase);
    expect(first.out).toContain('Made 2 districts and 3 schools.');
    expect(await counts(leagueId)).toEqual({ divisions: 2, teams: 3 });

    const again = structure(word, ['--apply'], `${slug}\n`);
    expect(again.status).toBe(0);
    expect(again.out).toContain('Made 0 districts and 0 schools.');
    expect(await counts(leagueId)).toEqual({ divisions: 2, teams: 3 });
    expect(await counts(bystander)).toEqual({ divisions: 0, teams: 0 });
  });

  it('refuses an account that is not the league’s, by name, changing nothing', async () => {
    const other = fresh();
    await makeMadeUpLeague(other);
    const r = run('load-league-structure.mjs', [
      '--hosted',
      '--from',
      structureFile,
      '--league',
      slug,
      '--as',
      `owner-${other}@example.test`,
    ]);
    expect(r.status).toBe(1);
    expect(r.err).toContain('That account may not do this in this league');
    expect(await counts(leagueId)).toEqual({ divisions: 2, teams: 3 });
  });
});

describe('transfer:tracker on a hosted database (step 2.271 part 2)', () => {
  const word = fresh();
  const slug = `made-up-${word}`;
  beforeAll(async () => {
    await makeMadeUpLeague(word);
  });
  const tracker = (league: string, season: string, as: string) =>
    run('transfer-tracker-games.mjs', [
      '--hosted',
      '--backup',
      path.join(scratch, 'no-backup-here'),
      '--work',
      path.join(scratch, 'work'),
      '--league',
      league,
      '--season',
      season,
      '--as',
      as,
    ]);

  it('finds the league, season and account there, and refuses by name what is not', () => {
    const owner = `owner-${word}@example.test`;
    expect(tracker('made-up-nowhere', 'Fall 2026', owner).err).toContain(
      'There is no league with that short name',
    );
    expect(tracker(slug, 'Spring 1999', owner).err).toContain(
      'The league has no season with that short name or name.',
    );
    expect(tracker(slug, 'Fall 2026', 'nobody@example.test').err).toContain(
      'There is no account with that email',
    );
    // Everything found and the account allowed: only then is the backup looked for.
    const r = tracker(slug, 'Fall 2026', owner);
    expect(r.status).toBe(1);
    expect(r.out).toContain(`League: ${slug}`);
    expect(r.err).toContain('There is no backup folder there.');
  });
});
