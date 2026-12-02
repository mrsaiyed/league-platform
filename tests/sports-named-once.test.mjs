// Step 2.290 (S-285, T2: no league or sport named in code): the sports are a data list in
// `packages/contracts/src/sports.ts`, and no other code file names a sport other than
// basketball, whose tracker is the one sport-specific code there is. Tests and their
// helpers may name a sport as made-up data; the message files hold each sport's name.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { sports } from '@srleagues/contracts';

/** Code files that may name a sport, each with its reason. */
const allowed = new Map([
  ['packages/contracts/src/sports.ts', 'the sports list itself'],
  ['packages/providers/src/sign-in/local/leaked-passwords.ts', 'a list of common passwords'],
  ['packages/database/src/seed/two-leagues-seed.ts', 'made-up data: a second program'],
]);
const allowedPlaces = [
  /\.test\.(ts|tsx|mjs)$/,
  /\.test-helper\.ts$/,
  /^tests\//,
  /^packages\/site\/src\/messages\//,
  /^apps\/live-stats\//,
];

/** The list's sports but basketball, and others an owner might type. */
const names = [
  ...sports.filter((s) => s.tracker !== true && !s.typedName).map((s) => s.key),
  'cricket',
  'hockey',
  'lacrosse',
  'rugby',
];
const namedWords = new RegExp(`\\b(${names.map((n) => n.replace(/_/g, ' ')).join('|')})\\b`);

/** A line's words: identifiers split at a capital (`isSoccer`), `_` and `-`, all lower case. */
function words(text) {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
}
const named = { test: (text) => namedWords.test(words(text)) };

/** Every code file git knows of that the rule covers. */
function codeFiles() {
  return execFileSync('git', ['ls-files', 'apps', 'packages', 'scripts', 'supabase'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter((file) => /\.(ts|tsx|mjs|js|sql)$/.test(file))
    .filter((file) => !allowed.has(file) && !allowedPlaces.some((place) => place.test(file)));
}

/** The files that name a sport, each with its first such line. */
export function filesNamingASport(files, read) {
  return files.flatMap((file) => {
    const line = read(file)
      .split('\n')
      .findIndex((text) => named.test(text));
    return line === -1 ? [] : [`${file}:${line + 1}`];
  });
}

test('the check knows every sport of the list but basketball', () => {
  assert.ok(names.includes('soccer') && names.includes('flag_football'));
  assert.ok(named.test("const sport = 'flag football';"));
  assert.ok(named.test("sport_key: 'volleyball'"));
  assert.ok(!named.test("sport_key: 'basketball'"));
});

test('it fails on a file outside the list that names a sport', () => {
  const planted = {
    'packages/core/src/a.ts': "if (sport === 'soccer') draws = true;",
    'packages/core/src/b.ts': 'const draws = isSoccer(league);',
    'packages/core/src/c.ts': 'export const soccerRules = {};',
    'packages/core/src/d.ts': 'const SOCCER_POINTS = 3;',
    'packages/core/src/e.sql': 'select sport_soccer from programs;',
    'packages/core/src/f.ts': 'const flagFootball = true;',
    'packages/core/src/g.ts': 'const sportKey = basketballKey;',
  };
  assert.deepEqual(
    filesNamingASport(Object.keys(planted), (file) => planted[file]),
    [
      'packages/core/src/a.ts:1',
      'packages/core/src/b.ts:1',
      'packages/core/src/c.ts:1',
      'packages/core/src/d.ts:1',
      'packages/core/src/e.sql:1',
      'packages/core/src/f.ts:1',
    ],
  );
});

test('no code file outside the sports list names a sport other than basketball', () => {
  const files = codeFiles();
  assert.ok(files.length > 500, `only ${files.length} files were read`);
  assert.deepEqual(
    filesNamingASport(files, (file) => readFileSync(file, 'utf8')),
    [],
    'a sport is named outside packages/contracts/src/sports.ts: use the list',
  );
});
