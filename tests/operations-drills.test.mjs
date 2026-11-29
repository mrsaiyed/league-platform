// Step 2.214 (T-165, T-661): the incident procedure and the game-night checklist each carry
// the date they were drilled on made-up data, and every command, script, file and browser
// test they name exists in this repository, so a page never sends the founder to a switch
// that is not there.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.join(import.meta.dirname, '..');
const pages = ['respond-to-an-incident.md', 'game-night-checklist.md'];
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
