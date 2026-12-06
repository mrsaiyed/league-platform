// Step 2.214 (T-165, T-661): the incident procedure and the game-night checklist each carry
// the date they were drilled on made-up data, and every command, script, file and browser
// test they name exists in this repository, so a page never sends the founder to a switch
// that is not there.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.join(import.meta.dirname, '..');
// Step 2.82 (T-1022): the four procedures of stage 2's records are drilled the same way.
const pages = [
  'respond-to-an-incident.md',
  'game-night-checklist.md',
  'run-the-al-hadi-transfer.md',
  'transfer-faraj-history.md',
  'association-demo.md',
];
const read = (name) => fs.readFileSync(path.join(root, 'docs/operations', name), 'utf8');
const scripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts;

for (const name of pages) {
  const page = read(name);

  test(`${name} carries its drill date and what was not drilled`, () => {
    const dated = /\*\*Drilled on \d{4}-\d{2}-\d{2} on made-up data\*\*/;
    const drill = page.indexOf('\n## The drill\n');
    assert.ok(drill > 0, 'no "The drill" section');
    assert.match(page.slice(0, page.indexOf('\n## ')), dated, 'no drill date at the top');
    assert.match(page.slice(drill), dated, 'no drill date in "The drill"');
    assert.match(page, /not drilled: needs the founder/i);
  });

  test(`every npm script ${name} names exists`, () => {
    const named = [...page.matchAll(/`npm run ([a-z][\w:-]*)/g)].map((m) => m[1]);
    assert.ok(named.length >= 1, 'no npm script named');
    assert.deepEqual(
      named.filter((script) => !(script in scripts)),
      [],
    );
  });

  test(`every file and browser test ${name} names exists`, () => {
    const files = [
      ...page.matchAll(/`(?:node )?((?:apps|packages|scripts|tests|docs|supabase)\/[\w./-]+)`?/g),
    ].map((m) => m[1].replace(/[.,)]+$/, ''));
    const links = [...page.matchAll(/\]\(([\w-]+\.md)(?:#[\w-]+)?\)/g)].map(
      (m) => `docs/operations/${m[1]}`,
    );
    const browserTests = [...page.matchAll(/`([a-z][\w-]*-test)`/g)].map(
      (m) => `tests/browser/${m[1]}.mjs`,
    );
    const all = [...files, ...links, ...browserTests];
    assert.ok(all.length >= 3, `only ${all.length} files named`);
    assert.deepEqual(
      all.filter((file) => !fs.existsSync(path.join(root, file))),
      [],
    );
  });

  test(`every address of the website ${name} names under /api/v1 has its route`, () => {
    const routes = [...page.matchAll(/`[^`]*?(\/api\/v1\/[\w/-]+)`/g)].map((m) => m[1]);
    assert.deepEqual(
      routes.filter(
        (route) => !fs.existsSync(path.join(root, 'apps/web/src/app', route, 'route.ts')),
      ),
      [],
    );
  });
}

test('the one-page first hour asks for continuous backup as the founder’s yes to a cost', () => {
  const page = read('respond-to-an-incident.md');
  const firstHour = page.slice(
    page.indexOf('## The first hour, on one page'),
    page.indexOf('## Noticing'),
  );
  assert.match(firstHour, /T-153/);
  assert.match(firstHour, /72 hours/);
  assert.match(page, /\*\*not built yet\*\*/);
});

test('the game-night checklist holds the watch line and the rehearsal game', () => {
  const page = read('game-night-checklist.md');
  assert.match(page, /"The game-night watch"/);
  assert.match(page, /## The rehearsal game/);
  assert.match(page, /T-160/);
});

// Step 2.214, fix round 1: the first hour stands alone, the restore of real data is not
// sent to the test copy's page, and the 72 hours are the league's clock, not ours.
test('the first hour holds its switches, a short message and how to reach the lead', () => {
  const page = read('respond-to-an-incident.md');
  const firstHour = page.slice(
    page.indexOf('## The first hour, on one page'),
    page.indexOf('## Noticing'),
  );
  for (const words of ['**Remove access**', '**Take off**', '**Suspend**', 'open the Claude app']) {
    assert.ok(firstHour.includes(words), `the first hour does not say ${words}`);
  }
  assert.match(
    firstHour,
    /there is an incident: read docs\/operations\/respond-to-an-incident\.md/,
  );
  assert.match(firstHour, /helps only from the moment it is switched on/);
  assert.equal(
    (firstHour.match(/^ {3}> /gm) ?? []).length,
    2,
    'the short message is not two lines',
  );
});

test('a spoiled real database is not sent to the test copy’s restore page', () => {
  const page = read('respond-to-an-incident.md');
  const row = page.split('\n').find((line) => line.startsWith('| The database is spoiled or lost'));
  assert.ok(row, 'no row for a spoiled database');
  assert.match(row, /\*\*Do not make a new project and do not delete one\.\*\*/);
  // Since step 2.210 the real restore exists; the row names it, never as "not built" (2.63 fix A).
  assert.match(row, /\[Restore the database\]\(restore-the-database\.md\)/);
  assert.doesNotMatch(row, /[Nn]ot built/);
  assert.match(read('restoring-the-database.md'), /For the test copy only; never for real data/);
});

test('the message to a league gives it no 72-hour clock of ours', () => {
  const page = read('respond-to-an-incident.md');
  const template = page.slice(page.indexOf('> **Subject'), page.indexOf('## What is written down'));
  assert.ok(template.length > 100, 'no template');
  assert.doesNotMatch(template, /72/);
  assert.match(page, /platform's own data \(accounts, sign-in emails, logs\)/);
  assert.match(page, /US state breach laws/);
});

test('the checklist warns before a take-over and mends a wrong tap by the screen’s words', () => {
  const page = read('game-night-checklist.md');
  for (const words of [
    '**Undo**',
    '**Reopen game**',
    '**Take back End game**',
    '**Activity log**',
    'Archive: not during a game',
    'write its score down',
  ]) {
    assert.ok(page.includes(words), `the checklist does not say ${words}`);
  }
});
