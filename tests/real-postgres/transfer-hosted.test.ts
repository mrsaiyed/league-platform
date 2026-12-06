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

/** Each kind the transfer makes, counted in one league: the games' lines included. */
const kinds = async (leagueId: string) => {
  const { rows } = await owner.query<Record<string, number>>(
    `select (select count(*) from seasons where league_id = $1)::int as seasons,
      (select count(*) from divisions where league_id = $1)::int as divisions,
      (select count(*) from teams where league_id = $1)::int as teams,
      (select count(*) from people where league_id = $1)::int as people,
      (select count(*) from roster_entries where league_id = $1)::int as roster_places,
      (select count(*) from games where league_id = $1)::int as games,
      (select count(*) from games where league_id = $1
        and status in ('final', 'forfeit'))::int as results,
      (select count(*) from awards where league_id = $1)::int as awards,
      (select count(*) from sponsors where league_id = $1)::int as sponsors,
      (select count(*) from player_game_stats where league_id = $1)::int as game_lines`,
    [leagueId],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('no counts');
  return row;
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

  it('--apply shows the dry run and the league as the database holds it, then asks; it makes it; again changes nothing; the totals agree; another league is untouched', async () => {
    const bystanderWord = fresh();
    const bystander = await makeMadeUpLeague(bystanderWord);
    const bystanderBefore = await count(bystander);

    const first = transfer(slug, handOver, ['--apply'], `${slug}\n`);
    expect(first.err).toBe('');
    expect(first.status).toBe(0);
    // The plan and the league read from the database come before the question (T-724).
    const asked = first.out.indexOf('To go ahead, type the league short name');
    const heading = first.out.indexOf(
      'What --apply will do (worked out just now by a dry run; nothing was changed yet):',
    );
    expect(heading).toBeGreaterThan(0);
    const wouldMake = first.out.indexOf('  Would make: 2 seasons');
    expect(wouldMake).toBeGreaterThan(heading);
    const alreadyThere = first.out.indexOf('  Already there from an earlier run');
    const inDatabase = first.out.indexOf(
      `The league in that database: Made-up ${word} League, short name ${slug}, unpublished (a draft).`,
    );
    expect(asked).toBeGreaterThan(0);
    expect(wouldMake).toBeGreaterThan(0);
    expect(wouldMake).toBeLessThan(asked);
    expect(alreadyThere).toBeGreaterThan(wouldMake);
    expect(alreadyThere).toBeLessThan(asked);
    expect(inDatabase).toBeGreaterThan(0);
    expect(inDatabase).toBeLessThan(asked);
    const made = await count(leagueId);
    expect(made).toBeGreaterThan(before);
    const { rows } = await owner.query<{ n: number }>(
      `select count(*)::int as n from games where league_id = $1 and status = 'final'`,
      [leagueId],
    );
    expect(rows[0]?.n).toBeGreaterThan(0);

    const kindsMade = await kinds(leagueId);
    expect(kindsMade.game_lines).toBeGreaterThan(0);
    const again = transfer(slug, handOver, ['--apply'], `${slug}\n`);
    expect(again.status).toBe(0);
    expect(await count(leagueId)).toBe(made);
    const zero =
      '0 seasons, 0 divisions, 0 teams, 0 people, 0 roster places, 0 games, 0 results, 0 awards, 0 sponsors and the play-by-play of 0 games.';
    // Every kind, the games' lines with their results: nothing made, nothing refused.
    expect(again.out).toContain(`\nMade: ${zero}\n`);
    expect(again.out).toContain(`\n  Would make: ${zero}\n`);
    expect(again.out).not.toContain('The platform refused these, or left them out');
    expect(await kinds(leagueId)).toEqual(kindsMade);

    const check = totals(slug);
    expect(check.err).toBe('');
    expect(check.status).toBe(0);
    expect(check.out).toMatch(/Database: the database \S+ on localhost:\d+/);
    const teamsChecked = Number(/Checked (\d+) teams' records/.exec(check.out)?.[1] ?? 0);
    expect(teamsChecked).toBeGreaterThan(0);

    // Isolation: the league next to it has nothing of the export.
    expect(await count(bystander)).toBe(bystanderBefore);
    expect(await kinds(bystander)).toEqual({
      seasons: 1,
      divisions: 0,
      teams: 0,
      people: 0,
      roster_places: 0,
      games: 0,
      results: 0,
      awards: 0,
      sponsors: 0,
      game_lines: 0,
    });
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
