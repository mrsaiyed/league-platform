// Step 2.210's done test (T-154, T-670): `npm run rehearse:restore` dumps a throw-away
// PostgreSQL holding the two made-up leagues as the tables' owner, restores it into a second,
// empty one after making the roles and logins first, and compares the two. It passes here,
// and with one table's rows left out of the restore it fails, naming that table and no
// other. It starts and stops two servers of its own (ports 54331 and 54332, folders
// .local/pg-restore-from and .local/pg-restore-to), never the one the other tests use.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

function rehearse(...args: string[]): { code: number | null; lines: string[] } {
  const run = spawnSync(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', 'scripts/rehearse-restore.mjs', ...args],
    { cwd: root, encoding: 'utf8', timeout: 540_000 },
  );
  return { code: run.status, lines: `${run.stdout}${run.stderr}`.split('\n') };
}

const leftOut = 'public.standings_adjustments';

describe('the restore rehearsal', () => {
  it('brings every table, the fence and the grants back, and the fence check passes', () => {
    const { code, lines } = rehearse();
    expect(lines.filter((line) => line.startsWith('DIFFERENT'))).toEqual([]);
    expect(lines).toContain('PASSED: the restore rehearsal brought everything back.');
    expect(lines).toContain('The fence check on the restored copy passed.');
    // The comparisons were made on rows that are there: two leagues, a row in every league table.
    expect(lines).toContain('SAME rows public.leagues: 2');
    expect(
      lines.some((line) => /^SAME rows public\.standings_adjustments: [1-9]\d*$/.test(line)),
    ).toBe(true);
    expect(lines.some((line) => /^SAME fence public\.games: .*forced yes/.test(line))).toBe(true);
    expect(lines.some((line) => /^SAME grants public\.games: .*app_user=/.test(line))).toBe(true);
    // Never a pass on an empty list (T-677): at least one SAME line of each kind, and at
    // least 200 comparisons in all.
    for (const kind of ['structure', 'functions', 'sequence', 'role-attributes', 'grants', 'rows'])
      expect(lines.some((line) => line.startsWith(`SAME ${kind} `))).toBe(true);
    expect(lines.filter((line) => /^(SAME|DIFFERENT) /.test(line)).length).toBeGreaterThanOrEqual(
      200,
    );
    expect(code).toBe(0);
  }, 600_000);

  it('fails, naming the table, when one table is left out of the restore', () => {
    const { code, lines } = rehearse('--leave-out', leftOut);
    const different = lines.filter((line) => line.startsWith('DIFFERENT'));
    expect(different).toHaveLength(1);
    expect(different[0]).toMatch(
      /^DIFFERENT rows public\.standings_adjustments: [1-9]\d* before, 0 after$/,
    );
    expect(lines).toContain(
      'FAILED: the restore rehearsal did not bring everything back (see above).',
    );
    expect(code).toBe(1);
  }, 600_000);
});
