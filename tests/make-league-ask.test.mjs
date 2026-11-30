// scripts/make-league.mjs at a terminal (step 2.260): given every answer as an option (the
// season's dates `none`) it asks nothing; with answers missing it first says what it waits
// for, and when the input closes at a question (Ctrl+D) it stops with one plain sentence,
// never ABORT_ERR. A terminal is made by `script` (util-linux), which a test of a question
// needs: readline asks only at a terminal. Nothing is made: the folder holds no database.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scriptFile = fileURLToPath(new URL('../scripts/make-league.mjs', import.meta.url));
const hasScript = spawnSync('script', ['--version'], { encoding: 'utf8' }).status === 0;
const quote = (word) => `'${word.replaceAll("'", "'\\''")}'`;

/** Runs the tool at a made-up terminal; Ctrl+D is typed after a few seconds. */
function atTerminal(args) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'make-league-ask-'));
  const command = [
    process.execPath,
    '--disable-warning=ExperimentalWarning',
    scriptFile,
    ...args,
    '--db',
    path.join(folder, 'no-database-here'),
  ]
    .map(quote)
    .join(' ');
  const r = spawnSync(
    'sh',
    ['-c', `(sleep 4; printf '\\004') | script -qec ${quote(command)} /dev/null`],
    { encoding: 'utf8', timeout: 60_000 },
  );
  fs.rmSync(folder, { recursive: true, force: true });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const everyAnswer = [
  ['--name', 'Made Up Hoops'],
  ['--short-name', 'made-up-hoops'],
  ['--sport', 'basketball'],
  ['--who-plays', 'adults'],
  ['--city', 'Springfield'],
  ['--time-zone', 'America/Chicago'],
  ['--contact-email', 'hello@example.test'],
  ['--owner-email', 'owner@example.test'],
  ['--season', 'Fall 2026'],
  ['--clock', 'stop'],
  ['--mercy-lead', 'none'],
  ['--team-fouls-reset', 'period'],
  ['--as', 'staff@example.test'],
].flat();

test(
  'every answer given as an option, the dates none: no question is asked',
  { skip: !hasScript },
  () => {
    const r = atTerminal([...everyAnswer, '--season-starts', 'none', '--season-ends', 'none']);
    assert.doesNotMatch(r.out, /It asks|First season starts|ABORT_ERR/);
    // It went on to the database, which is not there: nothing was made.
    assert.match(r.out, /There is no database in that folder/);
    assert.equal(r.status, 1);
  },
);

test(
  'the dates left as questions: it says what it waits for, and a closed input stops it plainly',
  { skip: !hasScript },
  () => {
    const r = atTerminal(everyAnswer);
    assert.match(
      r.out,
      /It asks 2 question\(s\), one at a time, and waits for your answer to each:/,
    );
    assert.match(r.out, /First season starts \(or give --season-starts\)/);
    assert.match(r.out, /First season ends \(or give --season-ends\)/);
    assert.match(
      r.out,
      /Stopped: a question got no answer, because the input closed\. Nothing was made\./,
    );
    assert.doesNotMatch(r.out, /ABORT_ERR|AbortError|at .*\.mjs/);
    assert.equal(r.status, 130);
  },
);
