// The rules of `npm run rehearse:restore` (step 2.210), without a database: the options,
// that every address is on this computer and the programs get no setting from the shell,
// the roles made first, the restore list with one table's rows left out, and the comparison.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  aclRoles,
  compareCopies,
  connectionArgs,
  exitCodeFor,
  lineFor,
  onThisComputer,
  programEnv,
  readOptions,
  rolesNotMadeFirst,
  rolesStatements,
  schemaArgs,
  schemasNotListed,
  totalsOf,
  withoutPublicSchema,
  withoutTableData,
} from '../scripts/rehearse-restore-rules.mjs';
import * as words from '../scripts/rehearse-restore.messages.mjs';

const table = (name, extra = {}) => ({
  name,
  kind: 'r',
  rows: 3,
  rowSecurity: true,
  forced: true,
  owner: 'postgres',
  acl: ['postgres=arwdDxt/postgres', 'app_user=arwd/postgres'],
  policies: [
    {
      name: 'league_fence',
      permissive: 'PERMISSIVE',
      roles: ['app_user'],
      command: 'ALL',
      using: '(league_id = current_league_id())',
      check: null,
    },
  ],
  ...extra,
});
const copy = (extra = {}) => ({
  tables: [table('public.games'), table('public.teams', { rows: 4 })],
  schemas: [{ name: 'public', owner: 'pg_database_owner', acl: ['app_user=U/pg_database_owner'] }],
  functions: [
    {
      schema: 'public',
      name: 'current_league_id()',
      owner: 'postgres',
      definer: false,
      acl: ['=X/postgres'],
    },
  ],
  sequences: [{ name: 'public.games_seq', last: '12' }],
  memberships: [
    { role: 'app_user', member: 'app_login', admin: false, inherit: true, set: true },
    { role: 'sign_in_store', member: 'app_login', admin: false, inherit: true, set: true },
  ],
  defaultRights: [],
  ...extra,
});
const differences = (before, after) =>
  compareCopies(before, after)
    .filter((r) => !r.same)
    .map(lineFor);

describe('the options', () => {
  it('takes --help and --leave-out with a table name, and nothing else', () => {
    assert.deepEqual(readOptions([]), { help: false, leaveOut: undefined });
    assert.deepEqual(readOptions(['--leave-out', 'games']), {
      help: false,
      leaveOut: 'public.games',
    });
    assert.equal(readOptions(['--leave-out', 'sign_in.codes']).leaveOut, 'sign_in.codes');
    assert.deepEqual(readOptions(['--leave-out', 'games; drop']), {
      problems: [words.badTable('games; drop')],
    });
    for (const argv of [['--host', 'db.example.com'], ['extra'], ['--db', 'x']])
      assert.deepEqual(readOptions(argv), { problems: [words.badOption] });
  });
});

describe('this computer only', () => {
  it('takes a plain address on localhost and refuses every other', () => {
    assert.deepEqual(onThisComputer('postgres://postgres:abc@localhost:54331/league_platform'), {
      host: 'localhost',
      port: '54331',
      user: 'postgres',
      password: 'abc',
      database: 'league_platform',
    });
    for (const url of [
      'postgres://postgres:abc@db.example.supabase.co:5432/postgres',
      'postgres://postgres:abc@127.0.0.2:5432/postgres',
      'postgres://postgres:abc@localhost:54331/league_platform?host=db.example.com',
      'postgresql://postgres:abc@db.example.com/postgres',
      'postgres://localhost:54331/league_platform',
      'not an address',
      undefined,
    ])
      assert.equal(onThisComputer(url), undefined, String(url));
  });

  it('gives the programs the host by name and no setting of the shell’s', () => {
    const env = programEnv(
      {
        PATH: '/bin',
        HOME: '/home/x',
        PGHOST: 'db.example.com',
        PGSERVICE: 'prod',
        DATABASE_URL: 'postgres://x@db.example.com/x',
      },
      { password: 'made-up', caFile: '/made-up/ca.crt' },
    );
    assert.deepEqual(Object.keys(env).sort(), [
      'HOME',
      'PATH',
      'PGCONNECT_TIMEOUT',
      'PGPASSWORD',
      'PGSSLMODE',
      'PGSSLROOTCERT',
    ]);
    assert.equal(env.PGSSLMODE, 'verify-full');
    const args = connectionArgs(onThisComputer('postgres://postgres:abc@localhost:54331/lp'));
    assert.deepEqual(args.slice(0, 2), ['--host', 'localhost']);
    assert.ok(!args.join(' ').includes('abc'));
  });
});

describe('the roles made first', () => {
  it('makes the three roles as the migrations do and the app’s login with the new password', () => {
    const statements = rolesStatements('0123456789abcdef0123456789abcdef');
    assert.equal(statements.length, 6);
    assert.match(statements[0], /^create role app_user with nologin nosuperuser .*nobypassrls$/);
    assert.ok(statements.includes('grant app_user to app_login'));
    assert.ok(statements.includes('grant sign_in_store to app_login'));
    assert.throws(() => rolesStatements("x'; drop role postgres; --"), TypeError);
  });

  it('names a role the copy needs that the page does not make', () => {
    assert.deepEqual(rolesNotMadeFirst(copy(), 'postgres'), []);
    const worker = copy({
      memberships: [
        ...copy().memberships,
        { role: 'queue_owner', member: 'worker_login', admin: false, inherit: true, set: true },
      ],
    });
    assert.deepEqual(rolesNotMadeFirst(worker, 'postgres'), ['worker_login']);
    const toPublic = copy({
      tables: [table('public.x', { policies: [{ ...table('x').policies[0], roles: ['public'] }] })],
    });
    assert.deepEqual(rolesNotMadeFirst(toPublic, 'postgres'), []);
  });

  it('dumps our schemas by name and names a schema the page does not list', () => {
    assert.deepEqual(schemaArgs().slice(0, 4), ['--schema', 'public', '--schema', 'sign_in']);
    assert.ok(schemaArgs().includes('pgboss'), 'waiting jobs are in the dump');
    assert.ok(!schemaArgs().includes('auth'), 'the sign-in service’s own schema is never dumped');
    const withAuth = copy({ schemas: [...copy().schemas, { name: 'auth', owner: 'x', acl: [] }] });
    assert.deepEqual(schemasNotListed(withAuth), ['auth']);
    assert.deepEqual(schemasNotListed(copy()), []);
  });

  it('reads the grantee and grantor of an ACL item', () => {
    assert.deepEqual(aclRoles('app_user=arwd/postgres'), ['app_user', 'postgres']);
    assert.deepEqual(aclRoles('=X/postgres'), ['PUBLIC', 'postgres']);
    assert.deepEqual(aclRoles('"odd ""name"""=U/postgres'), ['odd "name"', 'postgres']);
  });
});

describe('the restore list', () => {
  const list = [
    ';',
    '; Archive created at 2026-11-29',
    '5001; 1259 17000 TABLE public games postgres',
    '5100; 0 17000 TABLE DATA public games postgres',
    '5101; 0 17010 TABLE DATA public games_archive postgres',
    '5102; 0 17020 TABLE DATA sign_in games postgres',
  ].join('\n');

  it('leaves out only the rows of the one table named', () => {
    const cut = withoutTableData(list, 'public.games');
    assert.ok(!cut.list.includes('5100;'));
    for (const kept of ['5001;', '5101;', '5102;']) assert.ok(cut.list.includes(kept), kept);
  });

  it('leaves out the making of the schema public, which every new database has, not its grants', () => {
    const named = [
      '4; 2615 2200 SCHEMA - public pg_database_owner',
      '5; 0 0 ACL - SCHEMA public pg_database_owner',
      '6; 2615 16400 SCHEMA - platform postgres',
    ].join('\n');
    assert.equal(
      withoutPublicSchema(named),
      [
        '5; 0 0 ACL - SCHEMA public pg_database_owner',
        '6; 2615 16400 SCHEMA - platform postgres',
      ].join('\n'),
    );
  });

  it('says so when the dump holds no rows of that table', () => {
    assert.deepEqual(withoutTableData(list, 'public.nothing'), {
      problem: words.noSuchTableData('public.nothing'),
    });
  });
});

describe('the comparison', () => {
  it('finds two identical copies the same, one line per comparison', () => {
    const results = compareCopies(copy(), copy());
    assert.ok(results.every((r) => r.same));
    assert.equal(exitCodeFor(results, 0), 0);
    assert.equal(exitCodeFor(results, 1), 1, 'a failed fence check fails the rehearsal');
    const lines = results.map(lineFor);
    assert.ok(lines.includes('SAME rows public.games: 3'));
    assert.ok(lines.includes('SAME fence public.games: row security on, forced yes, 1 policies'));
    assert.ok(
      lines.includes(
        'SAME grants public.games: owner postgres; app_user=arwd/postgres postgres=arwdDxt/postgres',
      ),
    );
    assert.deepEqual(totalsOf(copy()), { tables: 2, rows: 7 });
  });

  it('names a table whose rows did not come back', () => {
    const after = copy({
      tables: [table('public.games', { rows: 0 }), table('public.teams', { rows: 4 })],
    });
    assert.deepEqual(differences(copy(), after), [
      'DIFFERENT rows public.games: 3 before, 0 after',
    ]);
    assert.equal(exitCodeFor(compareCopies(copy(), after), 0), 1);
  });

  it('names a table missing after, a fence not forced, a policy lost and a grant lost', () => {
    const missing = copy({ tables: [table('public.games')] });
    assert.ok(
      differences(copy(), missing).includes(
        'DIFFERENT rows public.teams: 4 before, (no table) after',
      ),
    );
    const loose = copy({
      tables: [
        table('public.games', { forced: false, policies: [] }),
        table('public.teams', { rows: 4, acl: ['postgres=arwdDxt/postgres'] }),
      ],
    });
    const lines = differences(copy(), loose);
    assert.equal(lines.length, 2);
    assert.match(
      lines[0],
      /^DIFFERENT fence public\.games: only before: forced yes; league_fence .* \| only after: forced no$/,
    );
    assert.equal(lines[1], 'DIFFERENT grants public.teams: only before: app_user=arwd/postgres');
  });

  it('names a schema grant, a function, a sequence and a membership that differ', () => {
    const after = copy({
      schemas: [{ name: 'public', owner: 'pg_database_owner', acl: [] }],
      functions: [{ ...copy().functions[0], definer: true }],
      sequences: [{ name: 'public.games_seq', last: '1' }],
      memberships: [copy().memberships[0]],
    });
    assert.deepEqual(
      differences(copy(), after).map((line) => line.split(':')[0]),
      [
        'DIFFERENT schema public',
        'DIFFERENT functions public',
        'DIFFERENT sequence public.games_seq',
        'DIFFERENT memberships roles',
      ],
    );
  });
});
