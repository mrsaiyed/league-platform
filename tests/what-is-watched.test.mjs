// Step 2.209: every figure on docs/operations/what-is-watched.md is marked "measured" or
// "to confirm", row by row and paragraph by paragraph, so no vendor's price or threshold is
// read as settled (fix round 1: prose figures too, in digits or in words).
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

// References are not figures: record and step numbers, spec sections, dates, code spans.
const withoutReferences = (text) =>
  text
    .replace(/`[^`]*`/g, '')
    .replace(
      /\bT\d*-\d+\b|\bT\d+ §\d+|§\d+|\bstep \d+(?:\.\d+)*|\bpart \d+|\d{4}-\d{2}-\d{2}/gi,
      '',
    );
const figure =
  /\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|sixty|ninety|hundred|thousand)\b/i;

test('every paragraph and list line of what-is-watched.md that holds a figure is marked', () => {
  const blocks = page
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block !== '' && !block.startsWith('|') && !block.startsWith('#'))
    .flatMap((block) => (block.startsWith('- ') ? block.split(/\n(?=- )/) : [block]));
  assert.ok(blocks.length >= 8, `only ${blocks.length} paragraphs found`);
  const unmarked = blocks.filter(
    (block) => figure.test(withoutReferences(block)) && !/measured|to confirm/.test(block),
  );
  assert.deepEqual(unmarked, []);
});

test('the page does not claim names are removed or the worker is checked from outside', () => {
  assert.match(page, /A bare name in free text can still pass/);
  assert.match(page, /no outside check reaches it/);
  assert.match(page, /Supabase projects do exist/);
  assert.doesNotMatch(page, /none of these accounts/);
});

test('the retention and the game-night line are on the page', () => {
  assert.match(page, /90 days at most/);
  assert.match(page, /T-650/);
  assert.match(page, /step 2\.82's game-night checklist/);
});
