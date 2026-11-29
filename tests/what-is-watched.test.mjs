// Step 2.209: every figure on docs/operations/what-is-watched.md is marked "measured" or
// "to confirm", row by row, so no vendor's price or threshold is read as settled.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const page = fs.readFileSync(
  path.join(import.meta.dirname, '..', 'docs/operations/what-is-watched.md'),
  'utf8',
);

test('every table row of what-is-watched.md that holds a figure is marked', () => {
  const rows = page
    .split('\n')
    .filter((line) => line.startsWith('|') && !/^\|\s*-/.test(line))
    .filter((line) => !/^\|\s*(What is asked|Alert|Number|Service)\s*\|/.test(line));
  assert.ok(rows.length >= 20, `only ${rows.length} rows found`);
  const unmarked = rows.filter((row) => /\d/.test(row) && !/measured|to confirm/.test(row));
  assert.deepEqual(unmarked, []);
});

test('the retention and the game-night line are on the page', () => {
  assert.match(page, /90 days at most/);
  assert.match(page, /T-650/);
  assert.match(page, /step 2\.82's game-night checklist/);
});
