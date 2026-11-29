// The two-league harness's door (step 2.208 part 2, T-685): an isolation file run with
// ISOLATION_ON_REAL_POSTGRES=1 opens its leagues on this server, seeded as the tables' owner,
// and catches what it catches on PGlite. Two of its groups that read teams are run: they pass
// with the fence on, and with the fence off on `teams` exactly those two fail, by name.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PostgresDriver } from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { switchFence } from '../../packages/database/src/real-postgres/real-postgres.test-helper.ts';
import { ownerSession } from './server.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const vitest = path.join(root, 'node_modules/vitest/vitest.mjs');
const file = 'packages/database/src/isolation/isolation-cases.test.ts';
const groups = ['findTeam', 'listTableTeams'];
const groupName = (name: string) =>
  `two-league isolation (T-65) no case of '${name}' reaches another league`;

type Report = {
  testResults: { assertionResults: { fullName: string; status: string }[] }[];
};

/** Runs the two groups through the door; each test's full name and its status. */
async function runThroughTheDoor(): Promise<Map<string, string>> {
  const folder = mkdtempSync(path.join(tmpdir(), 'isolation-door-'));
  const output = path.join(folder, 'report.json');
  try {
    const exit = await new Promise<number | null>((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          vitest,
          'run',
          file,
          '--no-file-parallelism',
          '-t',
          `'(${groups.join('|')})' reaches`,
          '--reporter=json',
          `--outputFile=${output}`,
        ],
        {
          cwd: root,
          env: { ...process.env, ISOLATION_ON_REAL_POSTGRES: '1' },
          stdio: ['ignore', 'ignore', 'pipe'],
        },
      );
      child.stderr.resume();
      child.on('error', reject);
      child.on('exit', resolve);
    });
    const report = JSON.parse(readFileSync(output, 'utf8')) as Report;
    const seen = new Map<string, string>([['(exit)', String(exit)]]);
    for (const result of report.testResults)
      for (const test of result.assertionResults) seen.set(test.fullName, test.status);
    return seen;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The tests that ran (not skipped by the filter), each with its status, by name. */
const ran = (seen: Map<string, string>) =>
  [...seen].filter(([name, status]) => name !== '(exit)' && status !== 'skipped').sort();

let owner: PostgresDriver;
beforeAll(async () => {
  owner = await ownerSession();
});
afterAll(async () => {
  await owner.close();
});

describe('the isolation harness through the door', () => {
  it('passes the teams groups with the fence on', { timeout: 300_000 }, async () => {
    const seen = await runThroughTheDoor();
    expect(ran(seen)).toEqual(groups.map((name) => [groupName(name), 'passed']).sort());
    expect(seen.get('(exit)')).toBe('0');
  });

  it(
    'fails exactly those groups, by name, with the fence off on teams',
    {
      timeout: 300_000,
    },
    async () => {
      await switchFence(owner, 'teams', 'off');
      let seen: Map<string, string>;
      try {
        seen = await runThroughTheDoor();
      } finally {
        await switchFence(owner, 'teams', 'on');
      }
      expect(ran(seen)).toEqual(groups.map((name) => [groupName(name), 'failed']).sort());
      expect(seen.get('(exit)')).toBe('1');
    },
  );
});
