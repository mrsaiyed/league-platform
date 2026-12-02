// Each structure check (scripts/structure) is proven two ways: it catches a
// violation planted in a throwaway repository (and nothing else fires), and the
// real repository passes. Every fixture runs every check, so a false positive
// from any rule fails the test that planted something else.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkStructure, report } from '../scripts/structure/index.mjs';
import { boundedListReasons, legacyFiles } from '../scripts/structure/config.mjs';
import { lex } from '../scripts/structure/source.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workspaces = [
  'apps/web',
  'apps/worker',
  'packages/contracts',
  'packages/sports',
  'packages/core',
  'packages/database',
  'packages/providers',
  'packages/ui',
  'packages/site',
  'packages/emails',
  'packages/observability',
];

/** A repository with every workspace (each with package.json and index.ts) plus `files`. */
function fixture(t, files, { extraWorkspaces = [], skipIndex = [], rootWorkspaces } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'structure-check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  const all = [...workspaces, ...extraWorkspaces];
  write(
    'package.json',
    JSON.stringify({ name: 'fixture', private: true, workspaces: rootWorkspaces ?? all }),
  );
  for (const dir of all) {
    const pkg = { name: '@srleagues/' + path.basename(dir), exports: { '.': './index.ts' } };
    write(dir + '/package.json', JSON.stringify(pkg));
    if (!skipIndex.includes(dir)) write(dir + '/index.ts', 'export {};\n');
  }
  for (const [rel, text] of Object.entries(files)) write(rel, text);
  return root;
}

/** Every violation of every rule, as "file:line [rule] message". */
function found(t, files, options) {
  return checkStructure(fixture(t, files, options)).violations.map(
    (v) => `${v.file}:${v.line} [${v.rule}] ${v.message}`,
  );
}

/** The violations are exactly `expected` ("file:line [rule]"), each with its message fragment. */
function assertExactly(list, expected) {
  const keys = list.map((line) => line.slice(0, line.indexOf(']') + 1));
  assert.deepEqual(
    [...keys].sort(),
    expected.map(([key]) => key).sort(),
    `violations were:\n${list.join('\n') || '(none)'}`,
  );
  for (const [key, fragment] of expected) {
    if (!fragment) continue;
    assert.ok(
      list.some((line) => line.startsWith(key) && line.includes(fragment)),
      `expected ${key} to mention "${fragment}", got:\n${list.join('\n')}`,
    );
  }
}

test('the real repository passes every structure check', () => {
  const { violations, fileCount } = checkStructure(repoRoot);
  assert.deepEqual(violations, []);
  assert.ok(fileCount > 10);
});

test('every legacy exemption is still needed', () => {
  const { violations } = checkStructure(repoRoot, { config: { legacyFiles: [] } });
  const failing = new Set(violations.map((v) => v.file));
  for (const file of legacyFiles) {
    assert.ok(failing.has(file), `${file} passes now: remove it from legacyFiles`);
  }
  for (const v of violations) {
    assert.ok(legacyFiles.includes(v.file), `${v.file} fails without being listed`);
    assert.ok(['T-22', 'T-27'].includes(v.rule), `legacy files only skip T-22 and T-27: ${v.rule}`);
  }
});

test('lexer: comments are ignored; strings, templates, imports and type-only imports are found', () => {
  const src = [
    "import { a } from './a.ts'; // from 'not-an-import'",
    "/* import 'nor-this' */ const re = /'[\"]/g; const b = x / 2;",
    'const t = sql`SELECT ${`/${inner}`} FROM t`;',
    "export * from '@srleagues/core';",
    "const lazy = await import('pg');",
    "import type { T } from './types.ts';",
    "import { type U, type V } from './more-types.ts';",
    "import { type W, value } from './mixed.ts';",
    "export type { X } from './x.ts';",
    "type Y = typeof import('./y.ts');",
  ].join('\n');
  const { imports, literals, code, bare } = lex(src);
  assert.deepEqual(
    imports.map((i) => `${i.spec}${i.typeOnly ? ' (type)' : ''}`),
    [
      './a.ts',
      '@srleagues/core',
      'pg',
      './types.ts (type)',
      './more-types.ts (type)',
      './mixed.ts',
      './x.ts (type)',
      './y.ts (type)',
    ],
  );
  assert.ok(!code.includes('not-an-import') && !code.includes('nor-this'));
  const outer = literals.find((l) => l.tag === 'sql');
  assert.equal(outer.value, 'SELECT ${`/${inner}`} FROM t');
  assert.ok(literals.some((l) => l.kind === 'template' && l.value === '/${inner}'));
  assert.ok(bare.includes('inner') && !bare.includes('SELECT'));
  assert.equal(code.split('\n').length, 10);
});

test('workspaces: globs are expanded, exports["."] is honored, and none found fails loudly', (t) => {
  const root = fixture(
    t,
    {
      'packages/ui/package.json': JSON.stringify({
        name: '@srleagues/ui',
        exports: { '.': { import: './src/main.ts' } },
      }),
      'packages/ui/src/main.ts': 'export const Button = 1;\n',
      'packages/site/package.json': JSON.stringify({
        name: '@srleagues/site',
        exports: { '.': './src/missing.ts' },
      }),
      'apps/web/src/a.ts': "import '@srleagues/ui';\nimport '@srleagues/site';\n",
    },
    { rootWorkspaces: ['apps/*', 'packages/*'] },
  );
  const result = checkStructure(root);
  assert.equal(result.fileCount > 20, true);
  assertExactly(
    result.violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.message}`),
    [['apps/web/src/a.ts:2 [T-22]', "'@srleagues/site' has no entry file"]],
  );

  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'structure-empty-'));
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }));
  fs.writeFileSync(path.join(empty, 'package.json'), JSON.stringify({ workspaces: ['nope/*'] }));
  assert.throws(() => checkStructure(empty), /found no workspaces/);
});

test('T-21 catches imports against the dependency direction', (t) => {
  assertExactly(
    found(t, {
      'packages/core/src/a.ts': "import { db } from '@srleagues/database';\n",
      'packages/core/src/b.ts': "import { x } from '../../database/index.ts';\n",
      'packages/contracts/src/c.ts': "import { add } from '@srleagues/core';\n",
      'packages/ui/src/d.ts': "import { add } from '@srleagues/core';\n",
      'apps/web/src/e.ts': "import { job } from '@srleagues/worker';\n",
      'packages/core/src/f.ts': "import x from '../../../apps/live-stats/service.ts';\n",
    }),
    [
      ['packages/core/src/a.ts:1 [T-21]', 'core may not import database'],
      ['packages/core/src/b.ts:1 [T-21]', 'core may not import database'],
      ['packages/core/src/b.ts:1 [T-22]', 'reaches into packages/database by path'],
      ['packages/contracts/src/c.ts:1 [T-21]', 'contracts may not import core'],
      ['packages/ui/src/d.ts:1 [T-21]', 'ui may not import core'],
      ['apps/web/src/e.ts:1 [T-21]', 'web may not import worker'],
      ['packages/core/src/f.ts:1 [T-21]', 'points outside the workspaces'],
    ],
  );
});

test('T-21 keeps React, vendor libraries and Node built-ins out of core', (t) => {
  assertExactly(
    found(t, {
      'packages/core/src/a.ts': "import React from 'react';\n",
      'packages/core/src/b.ts': "import Stripe from 'stripe';\n",
      'packages/core/src/c.ts': "import { readFile } from 'node:fs/promises';\n",
      'packages/core/src/view.tsx': 'export const V = () => null;\n',
      'packages/sports/src/d.ts': "import { z } from 'zod';\n",
      'packages/core/src/e.ts': "import { it } from 'vitest';\n",
    }),
    [
      ['packages/core/src/a.ts:1 [T-21]', "core may not use the library 'react'"],
      ['packages/core/src/b.ts:1 [T-21]', "core may not use the library 'stripe'"],
      ['packages/core/src/c.ts:1 [T-21]', "core may not use the Node built-in 'node:fs/promises'"],
      ['packages/core/src/view.tsx:1 [T-21]', 'core has no React'],
      ['packages/sports/src/d.ts:1 [T-21]', "sports may not use the library 'zod'"],
      ['packages/core/src/e.ts:1 [T-21]', "core may not use the library 'vitest'"],
    ],
  );
});

test('T-21 allows the directions and libraries the spec allows', (t) => {
  const test = "import { it } from 'vitest';\nimport fc from 'fast-check';\n";
  assertExactly(
    found(t, {
      'packages/core/src/a.ts': "import { z } from 'zod';\nimport '@srleagues/contracts';\n",
      'packages/core/src/a.test.ts': test + "import fs from 'node:fs';\n",
      'packages/core/src/a.spec.ts': test,
      'packages/core/src/build.test-helper.ts': "import { expect } from '@vitest/expect';\n",
      'packages/core/src/testing/two-leagues.ts': test,
      'packages/database/src/b.ts':
        "import { add } from '@srleagues/core';\nimport pg from 'pg';\n",
      'packages/providers/src/email.ts':
        "import { Resend } from 'resend';\nimport Stripe from 'stripe';\n",
      'packages/site/src/c.ts': "import { Button } from '@srleagues/ui';\n",
      'apps/web/src/d.tsx':
        "import '@srleagues/core';\nimport '@srleagues/database';\nimport '@srleagues/site';\n" +
        "import { useState } from 'react';\nimport { redirect } from 'next/navigation';\n",
    }),
    [],
  );
});

test('T-21 flags a workspace with no row in the dependency table', (t) => {
  assertExactly(found(t, {}, { extraWorkspaces: ['packages/extra'] }), [
    ['packages/extra/index.ts:1 [T-21]', 'packages/extra has no row in the dependency table'],
  ]);
});

test('T-22 catches deep imports across packages and core modules', (t) => {
  assertExactly(
    found(t, {
      'packages/core/src/sample.ts': 'export const add = 1;\n',
      'apps/web/src/a.ts': "import { add } from '@srleagues/core/src/sample.ts';\n",
      'apps/web/src/b.ts': "import { add } from '../../../packages/core/src/sample.ts';\n",
      'packages/core/src/modules/games/rules/score.ts': 'export const score = 1;\n',
      'packages/core/src/modules/games/index.ts': "export { score } from './rules/score.ts';\n",
      'packages/core/src/modules/standings/rules/table.ts':
        "import { score } from '../../games/rules/score.ts';\n",
    }),
    [
      [
        'apps/web/src/a.ts:1 [T-22]',
        "'@srleagues/core/src/sample.ts' reaches inside @srleagues/core",
      ],
      [
        'apps/web/src/b.ts:1 [T-22]',
        "reaches into packages/core by path. Import '@srleagues/core'",
      ],
      [
        'packages/core/src/modules/standings/rules/table.ts:1 [T-22]',
        "'../../games/rules/score.ts' reaches into the games module",
      ],
    ],
  );
});

test('T-22 allows index.ts imports and flags packages without one or with extra exports', (t) => {
  assertExactly(
    found(t, {
      'packages/core/src/modules/games/index.ts': "export { score } from './rules/score.ts';\n",
      'packages/core/src/modules/games/rules/score.ts': "import { x } from '../policy.ts';\n",
      'packages/core/src/modules/games/policy.ts': 'export const x = 1;\n',
      'packages/core/src/modules/standings/index.ts':
        "import { score } from '../games/index.ts';\n",
      'apps/web/src/a.ts': "import { add } from '@srleagues/core';\n",
    }),
    [],
  );
  assertExactly(
    found(
      t,
      {
        'packages/core/src/a.ts': "import { x } from '@srleagues/sports';\n",
        'packages/ui/package.json': JSON.stringify({
          name: '@srleagues/ui',
          exports: { '.': './index.ts', './src/*': './src/*' },
        }),
      },
      { skipIndex: ['packages/sports'] },
    ),
    [
      ['packages/core/src/a.ts:1 [T-22]', "'@srleagues/sports' has no entry file"],
      ['packages/ui/package.json:1 [T-22]', '@srleagues/ui exports ./src/*'],
    ],
  );
});

test('T-27 catches a league named in code but not in comments, seed or fixtures', (t) => {
  assertExactly(
    found(t, {
      'packages/core/src/a.ts':
        "// Faraj asked for this rule, which is fine to say in a comment.\nif (league.slug === 'farajleague') {}\n",
      'packages/core/src/b.ts': 'export const isAlHadi = (s: string) => s.length > 0;\n',
      'packages/site/src/c.tsx': 'export const C = () => <h1>TCSAAL standings</h1>;\n',
      'supabase/migrations/001.sql': "-- Faraj\ninsert into leagues (slug) values ('al-hadi');\n",
      'packages/ui/messages.json': '{ "title": "Welcome to Faraj League" }\n',
      'apps/web/public/about.html': '<p>Home of al_hadi</p>\n',
      'supabase/seed/leagues.sql': "insert into leagues (slug) values ('faraj');\n",
      'packages/core/src/fixtures/league.ts': "export const slug = 'faraj';\n",
    }),
    [
      ['packages/core/src/a.ts:2 [T-27]', 'names the league "faraj"'],
      ['packages/core/src/b.ts:1 [T-27]', 'names the league "AlHadi"'],
      ['packages/site/src/c.tsx:1 [T-27]', 'names the league "TCSAAL"'],
      ['packages/site/src/c.tsx:1 [T-187]', 'interface text "TCSAAL standings"'],
      ['supabase/migrations/001.sql:2 [T-27]', 'names the league "al-hadi"'],
      ['packages/ui/messages.json:1 [T-27]', 'names the league "Faraj"'],
      ['apps/web/public/about.html:1 [T-27]', 'names the league "al_hadi"'],
    ],
  );
});

test('SQL catches queries, sql templates, .sql files and drivers outside packages/database', (t) => {
  assertExactly(
    found(t, {
      'packages/core/src/a.ts': "const q = 'SELECT * FROM games WHERE id = $1';\n",
      'apps/web/src/b.ts': 'const q = sql`select 1`;\n',
      'apps/worker/src/c.ts': "const q = 'insert into games (id) values ($1)';\n",
      'apps/web/src/d.sql': 'select 1;\n',
      'packages/providers/src/e.ts':
        "import pg from 'pg';\nimport { PrismaClient } from '@prisma/client';\n",
      'packages/core/src/f.ts': 'const q = `UPDATE games SET score = ${n}`;\n',
    }),
    [
      ['packages/core/src/a.ts:1 [SQL]', 'has SQL text ("SELECT * FROM games WHERE id = $1")'],
      ['apps/web/src/b.ts:1 [SQL]', 'has a sql`...` query'],
      ['apps/worker/src/c.ts:1 [SQL]', 'has SQL text'],
      ['apps/web/src/d.sql:1 [SQL]', 'is a .sql file outside packages/database'],
      ['packages/providers/src/e.ts:1 [SQL]', "imports the database library 'pg'"],
      ['packages/providers/src/e.ts:2 [SQL]', "imports the database library '@prisma/client'"],
      ['packages/core/src/f.ts:1 [SQL]', 'has SQL text'],
    ],
  );
});

test('SQL catches lower-case statements with aliases and functions', (t) => {
  const plants = [
    'select count(*) from games',
    'select g.id, g.home_score as home from games g where g.league_id = $1',
    'select name from teams where id = $1',
    'select distinct team_id from rosters',
    'select * from players p join teams t on t.id = p.team_id',
    'insert into games values ($1, $2)',
    'insert into games (id, league_id) select id, league_id from drafts',
    'update games g set score = $2 where id = $1',
    'update players set name = $1',
    'delete from games where id = $1',
    'delete from games g using teams t where t.id = g.home_id',
    'delete from games;',
  ];
  const files = Object.fromEntries(
    plants.map((q, k) => [`packages/core/src/q${k}.ts`, `export const q = '${q}';\n`]),
  );
  assertExactly(
    found(t, files),
    plants.map((q, k) => [`packages/core/src/q${k}.ts:1 [SQL]`, 'has SQL text']),
  );
});

test('SQL leaves interface text and the allowed places alone', (t) => {
  const text = [
    'Select a team from the list',
    'Select one from below',
    'Select a team, then pick a player from the list',
    'Delete from this season',
    'Insert into the bracket by dragging',
    'Update your team settings',
    'Select players from the roster when ready',
  ];
  assertExactly(
    found(t, {
      'packages/database/src/games.ts':
        "import pg from 'pg';\nconst q = 'SELECT * FROM games WHERE id = $1';\n",
      'supabase/migrations/001-games.sql': 'create table games (id uuid primary key);\n',
      'packages/ui/messages.ts': `export const m = ${JSON.stringify(text)};\n`,
    }),
    [],
  );
});

test('T-34 catches hand-written league addresses outside the address helper', (t) => {
  assertExactly(
    found(t, {
      'apps/web/src/a.ts': 'const href = `/${league.slug}/schedule`;\n',
      'packages/emails/src/b.ts': 'const link = `${origin}/${leagueSlug}/register`;\n',
      'apps/web/src/c.ts': "const href = '/' + slug + '/admin';\n",
      'apps/worker/src/d.ts': "const link = baseUrl + '/' + league.slug;\n",
      'apps/worker/src/e.ts': 'const link = `https://example.test/${league.slug}`;\n',
      'apps/web/src/f.ts': "const href = 'https://example.test/' + leagueSlug;\n",
    }),
    [
      ['apps/web/src/a.ts:1 [T-34]', 'writes the address `/${league.slug}/schedule` by hand'],
      ['packages/emails/src/b.ts:1 [T-34]', 'writes the address'],
      ['apps/web/src/c.ts:1 [T-34]', 'joins a league into an address by hand'],
      ['apps/worker/src/d.ts:1 [T-34]', 'joins a league into an address by hand'],
      ['apps/worker/src/e.ts:1 [T-34]', 'writes the address'],
      ['apps/web/src/f.ts:1 [T-34]', 'joins a league into an address by hand'],
    ],
  );
});

test('T-34 leaves other paths, API and storage addresses, and the helper alone', (t) => {
  assertExactly(
    found(t, {
      'packages/core/src/modules/leagues/rules/league-url.ts':
        'export const leagueUrl = (l: { slug: string }, p: string) => `/${l.slug}/${p}`;\n',
      'apps/web/src/e.ts': [
        'const a = `/api/v1/games/${id}`;',
        'const b = leagueUrl(league, `teams/${team.slug}`);',
        "const c = '/account/inbox';",
        'const d = `/${locale}/help`;',
        'const e = `/api/v1/leagues/${leagueId}/games`;',
        'const f = `leagues/${leagueId}/logos/${file}`;',
        "const g = x + '/' + y;",
        "const h = '/api/v1/leagues/' + leagueId;",
        'const i = `${apiBase}/${leagueId}`;',
        "const j = '/api/v1/leagues' + '/' + leagueId;",
        "const k = path.join(dir, '/', name);",
      ].join('\n'),
    }),
    [],
  );
});

test('T-30 catches settings and secrets in browser code', (t) => {
  assertExactly(
    found(t, {
      'apps/web/src/a.tsx': "'use client';\nconst key = process.env.STRIPE_KEY;\n",
      'apps/web/src/b.tsx': '"use client";\nimport { url } from \'./settings.ts\';\n',
      'apps/web/src/settings.ts': "export const url = process.env['DATABASE_URL'];\n",
      'packages/ui/src/c.ts': 'const mode = import.meta.env.MODE;\n',
      'packages/core/src/d.ts': 'const { env } = process;\n',
      'apps/web/src/e.tsx': "'use client';\nimport { db } from '@srleagues/database';\n",
      'packages/site/src/f.ts': "const k = 'sk_live_abcdefgh12345678';\n",
      'apps/web/public/g.js': 'const s = process.env.SECRET;\n',
    }),
    [
      [
        'apps/web/src/a.tsx:2 [T-30]',
        "reads the environment but is browser code (marked 'use client')",
      ],
      [
        'apps/web/src/settings.ts:1 [T-30]',
        'reads the environment but is browser code (loaded by browser code apps/web/src/b.tsx)',
      ],
      [
        'packages/ui/src/c.ts:1 [T-30]',
        'reads the environment but is browser code (in packages/ui)',
      ],
      ['packages/core/src/d.ts:1 [T-30]', 'is in packages/core, which never reads settings'],
      ['apps/web/src/e.tsx:2 [T-30]', "imports packages/database ('@srleagues/database')"],
      ['packages/site/src/f.ts:1 [T-30]', 'looks like a Stripe key'],
      ['apps/web/public/g.js:1 [T-30]', 'browser code (served as is)'],
    ],
  );
});

test('T-30 lets instrumentation.ts read NEXT_RUNTIME, and nothing else of the environment (2.301)', (t) => {
  assertExactly(
    found(t, {
      'apps/web/src/instrumentation.ts': [
        "if (process.env.NEXT_RUNTIME === 'nodejs') {}",
        'const k = process.env.NEXT_RUNTIME_KEY;',
        'const s = process.env.SECRET;',
      ].join('\n'),
      'apps/web/src/other.ts': "if (process.env.NEXT_RUNTIME === 'nodejs') {}\n",
    }),
    [
      [
        'apps/web/src/instrumentation.ts:2 [T-30]',
        'reads the environment but is not a config module',
      ],
      [
        'apps/web/src/instrumentation.ts:3 [T-30]',
        'reads the environment but is not a config module',
      ],
      ['apps/web/src/other.ts:1 [T-30]', 'reads the environment but is not a config module'],
    ],
  );
});

test('T-30 follows @/ imports and workspace packages, and finds secret shapes in served files', (t) => {
  assertExactly(
    found(t, {
      'apps/web/src/components/chart.tsx': "'use client';\nimport { cfg } from '@/lib/cfg.ts';\n",
      'apps/web/src/lib/cfg.ts': 'export const cfg = process.env.API_KEY;\n',
      'apps/web/src/components/report.tsx':
        "'use client';\nimport { reportError } from '@srleagues/observability';\n",
      'packages/observability/index.ts': "export { reportError } from './src/report.ts';\n",
      'packages/observability/src/report.ts': 'export const dsn = process.env.SENTRY_DSN;\n',
      'apps/web/public/config.json': '{ "key": "re_abcdefghijklmnopqrstuvwx" }\n',
      'apps/web/public/index.html':
        '<script>const aws = "AKIAABCDEFGHIJKLMNOP";</script>\n<!-- postgres://app:hunter2@db.local/x -->\n',
      'packages/ui/src/token.ts':
        "export const t = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdEFGHijkl';\n",
    }),
    [
      [
        'apps/web/src/lib/cfg.ts:1 [T-30]',
        'loaded by browser code apps/web/src/components/chart.tsx',
      ],
      [
        'packages/observability/src/report.ts:1 [T-30]',
        'loaded by browser code packages/observability/index.ts',
      ],
      ['apps/web/public/config.json:1 [T-30]', 'looks like a Resend key'],
      ['apps/web/public/index.html:1 [T-30]', 'looks like an AWS access key'],
      ['apps/web/public/index.html:2 [T-30]', 'looks like a database address with a password'],
      ['packages/ui/src/token.ts:1 [T-30]', 'looks like a signed token (JWT)'],
    ],
  );
});

test('T-30 leaves server code, type-only imports and messages alone', (t) => {
  assertExactly(
    found(t, {
      'apps/web/src/server/config.ts': 'export const url = process.env.DATABASE_URL;\n',
      'apps/web/src/page.tsx': "import { db } from '@srleagues/database';\n",
      'packages/ui/messages.ts': "export const m = 'Set process.env.PORT to change the port';\n",
      'apps/web/src/h.tsx':
        "// 'use client' only counts as the first statement\nimport '@srleagues/database';\n",
      'apps/web/src/i.tsx':
        "'use client';\nimport type { Config } from './server/config.ts';\n" +
        "import { type Db } from '@srleagues/database';\n",
    }),
    [],
  );
});

test('T-30 allows reading process.env only in the config module files', (t) => {
  assertExactly(
    found(t, {
      'apps/web/src/server/config.ts': 'export const e = process.env;\n',
      'apps/web/src/server/config-schema.ts': 'export const url = process.env.DATABASE_URL;\n',
      'apps/worker/src/config.ts': 'export const e = process.env;\n',
      'apps/worker/src/job.ts': "const { env } = process;\nconst a = process['env'];\n",
      'packages/providers/src/mail.ts': 'export const k = process.env.RESEND_API_KEY;\n',
      'packages/database/src/pool.ts': "// reads process.env\nexport const m = 'process.env';\n",
    }),
    [
      ['apps/web/src/server/config-schema.ts:1 [T-30]', 'is not a config module'],
      ['apps/worker/src/job.ts:1 [T-30]', 'is not a config module'],
      ['apps/worker/src/job.ts:2 [T-30]', 'is not a config module'],
      ['packages/providers/src/mail.ts:1 [T-30]', 'call getConfig() instead'],
    ],
  );
});

test('T-183 catches drops and renames in a migration, wherever the SQL sits', (t) => {
  const m = 'supabase/migrations/';
  assertExactly(
    found(t, {
      [m + '0001_a.sql']: 'create table teams (id int);\nDROP TABLE old_teams;\n',
      [m + '0002_b.sql']: 'alter table teams drop column nickname;\n',
      [m + '0003_c.sql']: 'alter table teams\n  add column a int,\n  drop nickname;\n',
      [m + '0004_d.sql']: 'drop type if exists team_status;\ndrop view team_list;\n',
      [m + '0005_e.sql']: 'alter table teams rename to clubs;\n',
      [m + '0006_f.sql']: 'alter table teams rename column name to title;\n',
      [m + '0007_g.sql']: 'alter type team_status rename value $$a$$ to $$b$$;\n',
      [m + '0008_h.sql']: 'alter table teams set schema archive;\n',
      [m + '0009_i.sql']: 'do $$\nbegin\n  drop table scratch;\nend\n$$;\n',
      [m + '0010_j.sql']:
        "do $body$ begin execute 'alter table ' || quote_ident('t') || ' drop column x'; end $body$;\n",
      [m + '0011_k.sql']: 'alter type team_kind drop attribute size;\ndrop function f(int);\n',
      [m + '0012_l.sql']: 'alter table "Teams" drop "drop";\n',
    }),
    [
      [m + '0001_a.sql:2 [T-183]', 'drops in one step ("DROP TABLE old_teams")'],
      [m + '0002_b.sql:1 [T-183]', 'drops in one step ("drop column nickname")'],
      [m + '0003_c.sql:3 [T-183]', 'drops in one step ("drop nickname")'],
      [m + '0004_d.sql:1 [T-183]', 'drop type if exists team_status'],
      [m + '0004_d.sql:2 [T-183]', 'drop view team_list'],
      [m + '0005_e.sql:1 [T-183]', 'renames in one step ("alter table teams rename to clubs")'],
      [m + '0006_f.sql:1 [T-183]', 'renames in one step'],
      [m + '0007_g.sql:1 [T-183]', 'renames in one step'],
      [m + '0008_h.sql:1 [T-183]', 'renames in one step ("alter table teams set schema archive")'],
      [m + '0009_i.sql:3 [T-183]', 'drop table scratch'],
      [m + '0010_j.sql:1 [T-183]', 'builds SQL at run time ("execute'],
      [m + '0011_k.sql:1 [T-183]', 'drop attribute size'],
      [m + '0011_k.sql:2 [T-183]', 'drop function f(int)'],
      [m + '0012_l.sql:1 [T-183]', 'drops in one step'],
    ],
  );
});

test('T-183 leaves additions, safe drops, comments, names and string text alone', (t) => {
  const m = 'supabase/migrations/';
  assertExactly(
    found(t, {
      [m + '0001_a.sql']: [
        '-- We will drop table old_teams and rename x later (T-49).',
        '/* drop table a; /* nested: rename b */ drop table c; */',
        'create table teams (id int, drop_reason text, renamed_at timestamptz, "drop" int);',
        'alter table teams alter column drop_reason drop default;',
        'alter table teams alter column renamed_at drop not null;',
        'alter table teams drop constraint if exists teams_pkey;',
        'alter table teams alter column id drop identity if exists;',
        'drop index if exists teams_name_idx;',
        'drop policy if exists teams_read on teams;',
        'drop trigger if exists teams_touch on teams;',
        "comment on table teams is 'Rename requests go through support; we never drop teams.';",
        "insert into notes (body) values (E'don\\'t drop table teams');",
        "create function f() returns void language plpgsql as $$ begin raise exception 'cannot rename'; end $$;",
      ].join('\n'),
      'supabase/seed/teams.sql': 'drop table if exists teams;\n',
    }),
    [],
  );
});

test('T-183 reads dollar-quoted bodies as SQL without losing what follows them', (t) => {
  const m = 'supabase/migrations/';
  assertExactly(
    found(t, {
      // An apostrophe, a comment opener and a quote mark inside $$...$$ end with it.
      [m + '0001_a.sql']: 'comment on table t is $$it\'s /* "odd -- yes$$;\ndrop table x;\n',
      [m + '0002_b.sql']: [
        'create function f() returns void language plpgsql as $body$',
        'begin',
        "  -- don't worry",
        "  raise notice 'it''s fine';",
        '  drop table inside_body;',
        "  perform $q$ it's $q$;",
        'end',
        '$body$;',
        'truncate teams;',
      ].join('\n'),
    }),
    [
      [m + '0001_a.sql:2 [T-183]', 'drops in one step ("drop table x")'],
      [m + '0002_b.sql:5 [T-183]', 'drop table inside_body'],
      [m + '0002_b.sql:9 [T-183]', 'empties a table in one step ("truncate teams")'],
    ],
  );
});

test('T-183 reads single-quoted function and DO bodies as SQL', (t) => {
  const m = 'supabase/migrations/';
  assertExactly(
    found(t, {
      [m + '0001_a.sql']: "create function f() returns void language sql as 'drop table t';\n",
      [m + '0002_b.sql']:
        "create function g() returns void language plpgsql as '\nbegin\n" +
        "  raise exception ''cannot rename'';\n  alter table t rename to u;\nend';\n",
      [m + '0003_c.sql']: "do 'begin truncate t; end';\nselect 'drop table t' as text;\n",
      [m + '0004_d.sql']: "create function h() returns text language sql as E'select 1';\n",
    }),
    [
      [m + '0001_a.sql:1 [T-183]', 'drops in one step ("drop table t")'],
      [m + '0002_b.sql:4 [T-183]', 'renames in one step ("alter table t rename to u")'],
      [m + '0003_c.sql:1 [T-183]', 'empties a table in one step'],
    ],
  );
});

test('T-183 rejects dynamic SQL but not trigger calls or privileges', (t) => {
  const m = 'supabase/migrations/';
  assertExactly(
    found(t, {
      [m + '0001_a.sql']: "do $$ begin execute 'select 1'; end $$;\n",
      [m + '0002_b.sql']: "select format('%I', 'x');\n",
      [m + '0003_c.sql']: [
        'create trigger touch before update on t for each row execute function f();',
        'create trigger old before update on t for each row execute procedure f();',
        'grant execute on function f() to app;',
        'revoke execute on function f() from public;',
        'grant select, truncate on t to app;',
        'create or replace trigger kept before truncate on t for each statement execute function f();',
        'create trigger kept2 after insert or truncate on t for each statement execute function f();',
        "comment on table t is 'we never execute format(x)';",
      ].join('\n'),
    }),
    [
      [m + '0001_a.sql:1 [T-183]', 'builds SQL at run time ("execute'],
      [m + '0002_b.sql:1 [T-183]', 'builds SQL at run time ("format('],
    ],
  );
});

test('T-183 allows DROP IDENTITY, EXPRESSION, DEFAULT and NOT NULL only on a column', (t) => {
  const m = 'supabase/migrations/';
  assertExactly(
    found(t, {
      [m + '0001_a.sql']: [
        'alter table t alter column c drop identity;',
        'alter table t alter c drop expression;',
        'alter table "T" alter column "c" drop default, alter column d drop not null;',
        'alter domain score drop default;',
        'alter domain score drop not null;',
        'alter table only t alter column c drop default;',
      ].join('\n'),
      // Without ALTER [COLUMN] name, these drop a column called identity or expression.
      [m + '0002_b.sql']: 'alter table t drop identity;\nalter table t drop expression;\n',
      [m + '0003_c.sql']: 'alter table t drop not;\n',
    }),
    [
      [m + '0002_b.sql:1 [T-183]', 'drops in one step ("drop identity")'],
      [m + '0002_b.sql:2 [T-183]', 'drops in one step ("drop expression")'],
      [m + '0003_c.sql:1 [T-183]', 'drops in one step ("drop not")'],
    ],
  );
});

test('T-183 lets a reviewed file drop only while it matches its checksum', async (t) => {
  const { migrationChecksum } = await import('../scripts/structure/migration-safety.mjs');
  // Imported by path, not through @srleagues/database, on purpose: this compares the
  // gate's copy of the checksum with the runner's own, line for line. tests/ is outside
  // the workspaces, so the T-22 rule (packages only through index.ts) does not apply.
  const runner = await import('../packages/database/src/migrations/checksum.ts');
  const text =
    '-- step 2 of 2: release 7 stopped reading nickname.\nalter table teams drop nickname;\n';
  assert.equal(migrationChecksum(text), runner.migrationChecksum(text));
  const windows = String.fromCharCode(0xfeff) + text.replace(/\n/g, '\r\n');
  assert.equal(migrationChecksum(windows), runner.migrationChecksum(text));
  assert.equal(runner.migrationChecksum(windows), runner.migrationChecksum(text));

  const file = 'supabase/migrations/0002_drop_nickname.sql';
  const check = (files, allowed) =>
    checkStructure(fixture(t, files), {
      config: { migrationDropsAllowed: allowed },
    }).violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.message}`);
  const entry = { file, sha256: migrationChecksum(text), reason: 'release 7 stopped reading it' };

  assertExactly(check({ [file]: text }, [entry]), []);
  assertExactly(check({ [file]: text + 'drop table teams;\n' }, [entry]), [
    [file + ':1 [T-183]', 'changed after it was allowed to drop or rename'],
    [file + ':2 [T-183]', 'drops in one step ("drop nickname")'],
    [file + ':3 [T-183]', 'drops in one step ("drop table teams")'],
  ]);
  assertExactly(
    check({ [file]: 'select 1;\n' }, [{ ...entry, sha256: migrationChecksum('select 1;\n') }]),
    [[file + ':1 [T-183]', 'no longer drops or renames anything']],
  );
  assertExactly(check({}, [entry]), [
    ['scripts/structure/config.mjs:1 [T-183]', `names ${file}, which does not exist`],
  ]);

  // Dynamic SQL is allowed the same way, by review.
  const dynamic = "do $$ begin execute 'select 1'; end $$;\n";
  const dynamicEntry = { file, sha256: migrationChecksum(dynamic), reason: 'reviewed: no drops' };
  assertExactly(check({ [file]: dynamic }, [dynamicEntry]), []);

  // Entries must name a migration, give a reason and a checksum.
  const config = 'scripts/structure/config.mjs:1 [T-183]';
  assertExactly(
    check({ [file]: text, 'supabase/seed/a.sql': text }, [
      { ...entry, file: 'supabase/seed/a.sql' },
      { ...entry, reason: '  ' },
    ]),
    [
      [config, 'names supabase/seed/a.sql, which is not in supabase/migrations/'],
      [config, `entry for ${file} has no reason`],
      [file + ':2 [T-183]', 'drops in one step'],
    ],
  );
  assertExactly(check({ [file]: text }, [{ ...entry, sha256: 'abc' }]), [
    [config, `entry for ${file} has no sha256`],
    [file + ':2 [T-183]', 'drops in one step'],
  ]);
});

test('T-226 lets only the worker, its module and tests name a worker-only step', (t) => {
  const call =
    "import { issueInvitationLink } from '@srleagues/core';\nissueInvitationLink(tx, id);\n";
  assertExactly(
    found(t, {
      'apps/web/src/a.ts': call,
      'packages/database/src/b.ts': call,
      'apps/worker/src/send-email.ts': call,
      'packages/core/src/modules/access/invitation-link.ts':
        'export async function issueInvitationLink() {}\n',
      'packages/database/src/c.test.ts': call,
      'apps/web/src/d.ts':
        "// issueInvitationLink is the worker's\nconst s = 'issueInvitationLink';\n",
    }),
    [
      ['apps/web/src/a.ts:1 [T-226]', 'only the worker may call'],
      ['apps/web/src/a.ts:2 [T-226]', 'only the worker may call'],
      ['packages/database/src/b.ts:1 [T-226]', 'apps/worker/'],
      ['packages/database/src/b.ts:2 [T-226]', 'only the worker may call'],
    ],
  );
});

test('T-454 catches a league route or server action that skips the league gate', (t) => {
  const route = 'apps/web/src/app/api/v1/leagues/league/games/game';
  assertExactly(
    found(t, {
      // No gate at all, and a body read before the gate.
      [`${route}/a/route.ts`]:
        'export async function GET() {\n  return respond(await read());\n}\n',
      [`${route}/b/route.ts`]:
        'export async function POST(request) {\n  const body = await jsonBody(request);\n' +
        '  const endpoint = await leagueEndpoint(["b"]);\n  return respond(body, endpoint);\n}\n',
      // Gated: the body read after the gate; a comment naming it does not count.
      [`${route}/c/route.ts`]:
        'export async function POST(request) {\n  const endpoint = await leagueEndpoint(["c"]);\n' +
        '  return respond(await jsonBody(request), endpoint);\n}\n',
      [`${route}/d/route.ts`]:
        '// leagueEndpoint( is not called here\nexport async function GET() {\n  return x();\n}\n',
      // A server action with no gate, one through a helper of its file, one direct.
      'apps/web/src/features/a/actions.ts':
        "'use server';\nconst load = (s) => loadLeaguePage(s, 'admin', 'x');\n" +
        'export async function saveAction(s) {\n  await load(s);\n}\n' +
        "export async function goAction(s) {\n  await loadLeaguePage(s, 'site', 'x');\n}\n" +
        'export async function leakAction(s) {\n  await saveThing(s);\n}\n',
      // Not a server action: not checked.
      'apps/web/src/features/a/helpers.ts': 'export async function leak(s) {\n  return s;\n}\n',
      // Listed with why it reaches no league.
      'apps/web/src/server/sign-in/actions.ts':
        "'use server';\nexport async function signInAction() {}\n",
    }),
    [
      [`${route}/a/route.ts:1 [T-454]`, 'GET reaches a league without the league gate'],
      [`${route}/b/route.ts:1 [T-454]`, 'POST reaches a league without the league gate'],
      [`${route}/d/route.ts:2 [T-454]`, 'GET reaches a league without the league gate'],
      ['apps/web/src/features/a/actions.ts:9 [T-454]', 'leakAction does not pass the league gate'],
    ],
  );
});

test('T-454 catches a re-export, any handler, an inline action, a body read and a late gate', (t) => {
  const route = 'apps/web/src/app/api/v1/leagues/league/games/game';
  const ungated = (name) =>
    `export async function ${name}(req) {\n  return respond(await req.json());\n}\n`;
  const readFirst = (read) =>
    `export async function POST(r) {\n  const sent = ${read};\n` +
    "  const endpoint = await leagueEndpoint(['x']);\n  return respond(await sent, endpoint);\n}\n";
  assertExactly(
    found(t, {
      // Handlers written elsewhere, a list and a default: none can be read for the gate.
      [`${route}/re/route.ts`]: "export { GET, POST } from '../c/route.ts';\n",
      [`${route}/list/route.ts`]: 'async function GET() {}\nexport { GET };\n',
      [`${route}/all/route.ts`]: "export * from '../c/route.ts';\n",
      [`${route}/def/route.ts`]: 'export default async function handler() {}\n',
      // Every handler name is read, and any other exported name is refused.
      [`${route}/options/route.ts`]: ungated('OPTIONS'),
      [`${route}/head/route.ts`]: ungated('HEAD'),
      [`${route}/patch/route.ts`]: ungated('PATCH'),
      [`${route}/delete/route.ts`]: ungated('DELETE'),
      [`${route}/put/route.ts`]: ungated('PUT'),
      [`${route}/other/route.ts`]: ungated('handler'),
      // The body read before the gate, by any name, even unawaited.
      [`${route}/json/route.ts`]: readFirst('r.json()'),
      [`${route}/form/route.ts`]: readFirst('r.formData()'),
      [`${route}/text/route.ts`]: readFirst('r.text()'),
      [`${route}/bytes/route.ts`]: readFirst('r.arrayBuffer()'),
      // The gate only under an if, inside another call, after another await.
      [`${route}/if/route.ts`]:
        'export async function GET(request) {\n  if (request.url) {\n' +
        "    const endpoint = await leagueEndpoint(['f']);\n  }\n  return x();\n}\n",
      [`${route}/inside/route.ts`]:
        "export async function GET() {\n  return respond(await leagueEndpoint(['h']));\n}\n",
      [`${route}/late/route.ts`]:
        'export async function GET() {\n  const jar = await cookies();\n' +
        "  const endpoint = await leagueEndpoint(['g']);\n  return respond(jar, endpoint);\n}\n",
      // Passes: the route's params awaited first, the gate, then the body; a setting.
      [`${route}/fine/route.ts`]:
        "export const dynamic = 'force-dynamic';\n" +
        'export async function POST(request, { params }) {\n  const { game } = await params;\n' +
        "  const endpoint = await leagueEndpoint(['games', game]);\n" +
        '  return respond(await jsonBody(request), endpoint);\n}\n',
      // A server action written inline in a component.
      'apps/web/src/features/a/panel.tsx':
        'export default function Page() {\n  async function go() {\n    "use server";\n' +
        '    await save();\n  }\n  return go;\n}\n',
      // Not inline: a comment and a string that name it.
      'apps/web/src/features/a/note.tsx':
        "// 'use server' is not here\nexport const said = 'use server, said no one';\n",
    }),
    [
      [`${route}/re/route.ts:1 [T-454]`, 'exports only the handlers it writes itself'],
      [`${route}/list/route.ts:2 [T-454]`, 'exports only the handlers it writes itself'],
      [`${route}/all/route.ts:1 [T-454]`, 'exports only the handlers it writes itself'],
      [`${route}/def/route.ts:1 [T-454]`, 'exports only the handlers it writes itself'],
      [`${route}/options/route.ts:1 [T-454]`, 'OPTIONS reaches a league without the league gate'],
      [`${route}/head/route.ts:1 [T-454]`, 'HEAD reaches a league without the league gate'],
      [`${route}/patch/route.ts:1 [T-454]`, 'PATCH reaches a league without the league gate'],
      [`${route}/delete/route.ts:1 [T-454]`, 'DELETE reaches a league without the league gate'],
      [`${route}/put/route.ts:1 [T-454]`, 'PUT reaches a league without the league gate'],
      [`${route}/other/route.ts:1 [T-454]`, 'handler is exported by a league route'],
      [`${route}/json/route.ts:1 [T-454]`, 'reads the body before the gate'],
      [`${route}/form/route.ts:1 [T-454]`, 'reads the body before the gate'],
      [`${route}/text/route.ts:1 [T-454]`, 'reads the body before the gate'],
      [`${route}/bytes/route.ts:1 [T-454]`, 'reads the body before the gate'],
      [`${route}/if/route.ts:1 [T-454]`, 'not a statement of the handler itself'],
      [`${route}/inside/route.ts:1 [T-454]`, 'not a statement of the handler itself'],
      [`${route}/late/route.ts:1 [T-454]`, 'other than the route params is awaited'],
      ['apps/web/src/features/a/panel.tsx:3 [T-454]', 'a server action written inside'],
    ],
  );
});

test('T-923 lets only its one caller, its module and tests name a command behind a setting', (t) => {
  const call = "import { startLeague } from '@srleagues/core';\nstartLeague(c, i, d);\n";
  assertExactly(
    found(t, {
      'apps/web/src/server/other-action.ts': call,
      'apps/web/src/server/start-league.ts': call,
      'packages/core/src/modules/leagues/commands/start-league.ts':
        'export const startLeague = 1;\n',
      'packages/core/src/commands.ts': "export { startLeague } from './x.ts';\n",
      'apps/web/src/server/c.test.ts': call,
      'apps/web/src/d.ts': "// startLeague is the account page's\nconst s = 'startLeague';\n",
    }),
    [
      ['apps/web/src/server/other-action.ts:1 [T-923]', 'only apps/web/src/server/start-league.ts'],
      ['apps/web/src/server/other-action.ts:2 [T-923]', 'START_A_LEAGUE'],
    ],
  );
});

test('a planted violation of any rule fails the gate', (t) => {
  const plants = {
    'T-21': { 'packages/core/src/a.ts': "import '@srleagues/database';\n" },
    'T-22': { 'apps/web/src/a.ts': "import '@srleagues/core/src/x.ts';\n" },
    'T-27': { 'apps/web/src/a.ts': "const s = 'faraj';\n" },
    SQL: { 'apps/web/src/a.ts': "const q = 'delete from games where id = $1';\n" },
    'T-34': { 'apps/web/src/a.ts': 'const u = `/${league.slug}/news`;\n' },
    'T-30': { 'packages/ui/src/a.ts': 'const u = process.env.X;\n' },
    'T-183': { 'supabase/migrations/0001_a.sql': 'drop table teams;\n' },
    'T-226': { 'apps/web/src/a.ts': 'issueInvitationLink(tx, id);\n' },
    'T-923': { 'apps/web/src/a.ts': 'startLeague(c, i, d);\n' },
    'T-187': { 'apps/web/src/a.tsx': 'export const A = () => <p>Save changes</p>;\n' },
    'T-454': { 'apps/web/src/a.ts': "'use server';\nexport async function leakAction() {}\n" },
    'NODE-TS': {
      'packages/database/index.ts': "export { E } from './src/e.ts';\n",
      'packages/database/src/e.ts': 'export class E {\n  constructor(readonly x: string) {}\n}\n',
    },
  };
  const quiet = () => {};
  for (const [rule, files] of Object.entries(plants)) {
    const result = checkStructure(fixture(t, files));
    assert.deepEqual([...new Set(result.violations.map((v) => v.rule))], [rule], rule);
    assert.equal(report(result, quiet, quiet), 1, rule);
  }
  assert.equal(report(checkStructure(fixture(t, {})), quiet, quiet), 0);

  const cli = path.join(repoRoot, 'scripts/structure/index.mjs');
  const failed = spawnSync(process.execPath, [cli, fixture(t, plants['T-21'])], {
    encoding: 'utf8',
  });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /packages\/core\/src\/a\.ts:1 \[T-21\] core may not import database/);
  const passed = spawnSync(process.execPath, [cli, repoRoot], { encoding: 'utf8' });
  assert.equal(passed.status, 0, passed.stderr);
});

test('NODE-TS catches what Node cannot strip, in any file Node runs itself, at its line', (t) => {
  assertExactly(
    found(t, {
      // The database package: the web server has Node load it at run time.
      'packages/database/index.ts': [
        "export { NotPlain } from './src/not-plain.ts';",
        "import { type Kind } from './src/kind.ts';",
        "export const later = () => import('./src/later.ts');",
        "export * from './src/helper.ts';",
        '',
      ].join('\n'),
      // The very form that stopped the web server on GitHub (step 2.149).
      'packages/database/src/not-plain.ts': [
        '// constructor(readonly inAComment: string) is not code',
        'export class NotPlain extends Error {',
        '  constructor(',
        '    readonly entry: string,',
        '  ) {',
        '    super(entry);',
        '  }',
        '}',
        '',
      ].join('\n'),
      // `import { type Kind }` still loads the file.
      'packages/database/src/kind.ts': 'export enum Kind {\n  A,\n}\n',
      // So does a dynamic import of a written name.
      'packages/database/src/later.ts': 'export namespace Later {\n  export const a = 1;\n}\n',
      // A test helper that code Node runs loads: Node would run it in the app.
      'packages/database/src/helper.ts': "export * from './made-up.test-helper.ts';\n",
      'packages/database/src/made-up.test-helper.ts':
        'export class H {\n  constructor(private h: number) {}\n}\n',
      // Next.js loads its config with Node.
      'apps/web/next.config.ts': "import config from './settings.ts';\nexport default config;\n",
      'apps/web/settings.ts':
        'class S {\n  constructor(public s = 1) {}\n}\nexport default new S();\n',
    }),
    [
      [
        'packages/database/src/not-plain.ts:4 [NODE-TS]',
        'parameter property is not supported in strip-only mode". Node runs it itself (loaded by packages/database/index.ts)',
      ],
      ['packages/database/src/kind.ts:1 [NODE-TS]', 'enum is not supported'],
      ['packages/database/src/later.ts:1 [NODE-TS]', 'namespace'],
      [
        'packages/database/src/helper.ts:1 [NODE-TS]',
        'loads the test file packages/database/src/made-up.test-helper.ts',
      ],
      ['packages/database/src/made-up.test-helper.ts:2 [NODE-TS]', 'parameter property'],
      ['apps/web/settings.ts:2 [NODE-TS]', 'parameter property'],
    ],
  );
});

test('NODE-TS leaves alone what Node never runs itself, and what strips', (t) => {
  assertExactly(
    found(t, {
      'packages/database/index.ts': [
        "import type { OnlyAType } from './src/only-a-type.ts';",
        "export type { Also } from './src/also.ts';",
        "export { fine } from './src/fine.ts';",
        '',
      ].join('\n'),
      // Reached only by type: Node never loads them.
      'packages/database/src/only-a-type.ts':
        'export class OnlyAType {\n  constructor(readonly x: string) {}\n}\n',
      'packages/database/src/also.ts': 'export enum Also {\n  A,\n}\n',
      // Types Node strips.
      'packages/database/src/fine.ts':
        'export const fine = <T,>(value: T): T => value;\nexport interface I { readonly a: string }\ndeclare enum Gone { A }\n',
      // A test, run by the test runner, which compiles it.
      'packages/database/src/a.test.ts': 'class T {\n  constructor(readonly t: string) {}\n}\n',
      // Web app code is compiled by Next.js's bundler, not stripped by Node.
      'apps/web/src/bundled.ts': 'export class B {\n  constructor(private b: number) {}\n}\n',
    }),
    [],
  );
});

test('every file NODE-TS starts from is still there', async () => {
  const { nodeEntries, nodeEntryFolders } = await import('../scripts/structure/config.mjs');
  for (const rel of nodeEntries) {
    assert.ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} is gone: update nodeEntries`);
  }
  for (const rel of nodeEntryFolders) {
    assert.ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} is gone: update nodeEntryFolders`);
  }
});

test('NODE-TS follows a script outside the scanned folders into what it loads', (t) => {
  assertExactly(
    found(t, {
      // scripts/ is not scanned by the other checks; Node runs every file in it.
      'scripts/make-something.mjs': [
        "import { made } from '@srleagues/providers';",
        "import { helper } from './make-something-helper.ts';",
        'export const both = [made, helper];',
        '',
      ].join('\n'),
      'scripts/make-something-helper.ts':
        'export enum Helper {\n  A,\n}\nexport const helper = 1;\n',
      'packages/providers/index.ts': "export * from './src/made.ts';\n",
      'packages/providers/src/made.ts':
        'export class Made {\n  constructor(protected m: string) {}\n}\nexport const made = 1;\n',
    }),
    [
      // An entry itself: every file in scripts/ is one.
      ['scripts/make-something-helper.ts:1 [NODE-TS]', 'enum is not supported'],
      ['packages/providers/src/made.ts:2 [NODE-TS]', 'loaded by packages/providers/index.ts'],
    ],
  );
});

// scripts/structure/no-any.mjs (T-543).
test('T-32 catches an explicit any and an unexplained ts-ignore, not words or explained ones', (t) => {
  assertExactly(
    found(t, {
      'packages/core/src/a.ts': [
        'export const f = (x: any) => x;',
        'export const g = (y: unknown) => y as any;',
        'export const list: Array<any> = [];',
        'type Loose = any;',
        'export const many: string | any[] = [];',
      ].join('\n'),
      'packages/core/src/b.ts': [
        '// @ts-ignore',
        'export const b = 1;',
        '/* @ts-expect-error */',
        'export const c = 2;',
      ].join('\n'),
      'packages/core/src/c.ts': [
        "// Any team may play; 'any' in a comment is a word.",
        "export const word = 'pick any day';",
        'export const anyway = (any: string) => any.length;',
        '// @ts-expect-error: the planted call leaves out its required argument.',
        'export const d = 3;',
        '// @ts-expect-error -- the old type said the field was optional.',
        'export const e = 4;',
      ].join('\n'),
      'packages/core/src/d.mjs': 'export const h = (x /* : any */) => x;\n',
      // The step 2.99 review's cases (M6).
      'packages/core/src/zz-planted-review.ts': [
        'export type C<T> = T extends string ? any : never;',
        'export type Pair = [any, string];',
        '// @ts-nocheck',
        '// @ts-ignore TODO',
        'export const z = 1;',
        '// @ts-ignore TODO FIXME later',
        'export const y = 2;',
        'export type Ok<T> = T extends string ? T : never;',
        'export const pick = (any: boolean) => (any ? 1 : 2);',
      ].join('\n'),
    }),
    [
      ['packages/core/src/a.ts:1 [T-32]', 'uses an explicit `any`'],
      ['packages/core/src/a.ts:2 [T-32]', 'unknown` and narrow it'],
      ['packages/core/src/a.ts:3 [T-32]'],
      ['packages/core/src/a.ts:4 [T-32]'],
      ['packages/core/src/a.ts:5 [T-32]'],
      ['packages/core/src/b.ts:1 [T-32]', 'has @ts-ignore with no reason after it'],
      ['packages/core/src/b.ts:3 [T-32]', 'has @ts-expect-error with no reason'],
      ['packages/core/src/zz-planted-review.ts:1 [T-32]', 'uses an explicit `any`'],
      ['packages/core/src/zz-planted-review.ts:2 [T-32]', 'uses an explicit `any`'],
      ['packages/core/src/zz-planted-review.ts:3 [T-32]', 'has @ts-nocheck'],
      ['packages/core/src/zz-planted-review.ts:4 [T-32]', 'has @ts-ignore with no reason'],
      ['packages/core/src/zz-planted-review.ts:6 [T-32]', 'has @ts-ignore with no reason'],
    ],
  );
});

// Step 2.216 (T-907, T8 §2): a list query says how many rows it reads.
const plantedQueries = {
  // Planted: a whole table, no limit, no reason.
  'packages/database/src/queries/list-everything.ts': [
    'export async function listEverything(tx) {',
    "  return tx.selectFrom('games').selectAll().where('league_id', '=', 1).execute();",
    '}',
  ].join('\n'),
  'packages/database/src/queries/kinds.ts': [
    'export async function kinds(tx, sql) {',
    "  const paged = await tx.selectFrom('games').selectAll().limit(50).offset(50).execute();",
    "  const one = await tx.selectFrom('games').selectAll().executeTakeFirst();",
    "  // Bounded: one game's plays, a few hundred at most.",
    "  const plays = await tx.selectFrom('plays').selectAll().execute();",
    '  // Bounded: x',
    "  const vague = await tx.selectFrom('plays').selectAll().execute();",
    "  await tx.insertInto('games').values({}).returning('id').execute();",
    "  await tx.updateTable('games').set({ a: 1 }).returning('id').execute();",
    '  await sql`select pg_advisory_xact_lock(1)`.execute(tx);',
    '  const raw = await sql`select * from people where league_id = 1`.execute(tx);',
    '  const rawPage = await sql`select * from people limit 20`.execute(tx);',
    '  return [paged, one, plays, vague, raw, rawPage];',
    '}',
  ].join('\n'),
  // The typed raw form and queries kept in a variable (review H1 of step 2.216).
  'packages/database/src/queries/hidden.ts': [
    'export async function hidden(tx, sql, built) {',
    '  const typed = await sql<{ id: string }>`select id from people`.execute(tx);',
    '  const nested = await sql<{ a: Array<string> }>`',
    '    select a from people`.execute(tx);',
    "  let query = tx.selectFrom('games').selectAll();",
    "  if (built) query = query.where('id', '=', 1);",
    "  const kept = await query.orderBy('id').execute();",
    "  let page = tx.selectFrom('games').selectAll().limit(20);",
    "  const paged = await page.orderBy('id').execute();",
    "  let removal = tx.deleteFrom('games');",
    "  if (built) removal = removal.where('id', '=', 1);",
    '  await removal.execute();',
    '  await sql`savepoint one`.execute(tx);',
    '  await tx.transaction().execute(async () => 1);',
    "  const elsewhere = await built(tx).orderBy('id').execute();",
    "  const ordered = await tx.selectFrom('games').selectAll().orderBy(sql`id desc`).execute();",
    '  return [typed, nested, kept, paged, elsewhere, ordered];',
    '}',
  ].join('\n'),
  // Not a query folder, and a test: not judged.
  'packages/database/src/db/helper.ts':
    "export const all = (tx) => tx.selectFrom('games').selectAll().execute();\n",
  'packages/database/src/queries/kinds.test.ts':
    "export const all = (tx) => tx.selectFrom('games').selectAll().execute();\n",
};

test('T-907 fails a list query with no limit, page or written reason, in plain words', (t) => {
  assertExactly(found(t, plantedQueries), [
    ['packages/database/src/queries/list-everything.ts:2 [T-907]', 'reads a list with no limit'],
    ['packages/database/src/queries/kinds.ts:7 [T-907]', '"// Bounded: ..."'],
    ['packages/database/src/queries/kinds.ts:11 [T-907]', 'a page, or a written reason'],
    ['packages/database/src/queries/hidden.ts:2 [T-907]', 'reads a list with no limit'],
    ['packages/database/src/queries/hidden.ts:3 [T-907]', 'reads a list with no limit'],
    ['packages/database/src/queries/hidden.ts:7 [T-907]', 'reads a list with no limit'],
    ['packages/database/src/queries/hidden.ts:15 [T-907]', 'cannot tell what it reads'],
    ['packages/database/src/queries/hidden.ts:16 [T-907]', 'lock of the named rows'],
  ]);
  // npm run check runs the same command and says it in plain words.
  const cli = path.join(repoRoot, 'scripts/structure/index.mjs');
  const failed = spawnSync(process.execPath, [cli, fixture(t, plantedQueries)], {
    encoding: 'utf8',
  });
  assert.equal(failed.status, 1);
  assert.match(
    failed.stderr,
    /list-everything\.ts:2 \[T-907\] reads a list with no limit\. Add a limit, a page, or a written reason "\/\/ Bounded: \.\.\." on the line above/,
  );
});

test("T-907's list of files with a written reason passes them, and fails one no longer needed", (t) => {
  const listed = 'packages/database/src/queries/list-everything.ts';
  const done = 'packages/database/src/queries/done.ts';
  const repo = fixture(t, {
    [listed]: plantedQueries[listed],
    [done]: "export const one = (tx) => tx.selectFrom('games').selectAll().limit(1).execute();\n",
  });
  const run = (reasons) =>
    checkStructure(repo, { config: { boundedListReasons: reasons }, only: ['T-907'] }).violations;
  assert.deepEqual(run({ [listed]: 'one league of made-up games.' }), []);
  const stale = run({ [listed]: 'one league of made-up games.', [done]: 'it had none.' });
  assert.deepEqual(
    stale.map((v) => `${v.file}:${v.line}`),
    [`${done}:1`],
  );
  assert.match(stale[0].message, /no list without a limit any more\. Take its line out/);
});

test("every file in T-907's list exists and has its reason", () => {
  for (const [rel, why] of Object.entries(boundedListReasons)) {
    assert.ok(fs.existsSync(path.join(repoRoot, rel)), rel);
    assert.ok(why.split(' ').length >= 4, rel);
  }
});
