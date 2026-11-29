// `npm run rehearse:restore` (step 2.210, T-154, T-155, T-670): rehearses
// docs/operations/restore-the-database.md on this computer, made-up data only (T-201):
//
// 1. a throw-away PostgreSQL (step 2.202) with every migration applied, and in it the two
//    made-up leagues of the two-league seed, a row in every league table (the seed
//    npm run check:real-database commits, makeEveryTableWorld), committed as the owner;
// 2. the copy before read: every table's rows, the fence (row security on and forced,
//    every policy), the grants, functions, sequences and role memberships;
// 3. a dump with pg_dump as the tables' owner, custom format;
// 4. a second throw-away PostgreSQL started bare (the owner and an empty database, as a
//    new Supabase project is), the roles and logins made first, the app's login with the
//    new password that server's start made, then pg_restore as the owner in one
//    transaction, stopping at the first error;
// 5. the copy after read and compared, one line per comparison, and
//    npm run check:real-database run against the restored copy (step 2.208's fence check).
//
// Exit code 0 when every comparison is the same and that check passes, 1 on a difference,
// 2 when it could not run. It only ever reaches the two servers it started: their addresses
// must be plainly on localhost, and pg_dump and pg_restore get no setting from the shell
// (rehearse-restore-rules.mjs). It always stops what it started and removes the dump.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMigrations, connectPostgresDriver } from '@srleagues/database';
import { makeEveryTableWorld } from './check-real-database-world.mjs';
import { findPostgres } from './real-postgres-rules.mjs';
import {
  afterTheRestore,
  appLoginStatements,
  aroundTheRestore,
  compareCopies,
  connectionArgs,
  exitCodeFor,
  hostedApiRolesStatements,
  lineFor,
  onThisComputer,
  programEnv,
  readOptions,
  rolesNotMadeFirst,
  rolesStatements,
  schemaArgs,
  schemasNotListed,
  servers,
  totalsOf,
  withoutPublicSchema,
  withoutTableData,
  workFolder,
} from './rehearse-restore-rules.mjs';
import * as words from './rehearse-restore.messages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const started = { from: false, to: false };

class StepFailed extends Error {
  constructor(code, output = '') {
    super(code);
    this.output = output;
  }
}

async function step(id, work) {
  console.log(words.doing[id]);
  try {
    return await work();
  } catch (error) {
    const code = error instanceof StepFailed ? error.message : codeOf(error);
    console.error(words.stepFailed(words.doing[id], code));
    if (error instanceof StepFailed && error.output) {
      console.error(words.outputTail);
      const tail = error.output.replace(/\r/g, '').trimEnd().split('\n').slice(-15);
      console.error(tail.map((line) => `  | ${line}`).join('\n'));
    }
    throw new Error('stopped');
  }
}

/** A short code (SQLSTATE or the like), never a message: one can repeat an address. */
const codeOf = (error) => {
  const code = typeof error === 'object' && error !== null ? error.code : undefined;
  return typeof code === 'string' && /^[A-Za-z0-9_]{2,40}$/.test(code) ? code : 'no-code';
};

function startServer(which) {
  const { folder, port, bare } = servers[which];
  const args = ['scripts/real-postgres.mjs', 'start', '--folder', folder, '--port', String(port)];
  if (bare) args.push('--bare');
  const run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' });
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  if (run.status !== 0 || !/^Started /m.test(output)) {
    console.error(words.notStarted(which));
    throw new StepFailed(`exit ${run.status}`, output);
  }
  started[which] = true;
}

function stopServer(which) {
  if (!started[which]) return;
  const run = spawnSync(
    process.execPath,
    ['scripts/real-postgres.mjs', 'stop', '--folder', servers[which].folder],
    { cwd: root, encoding: 'utf8' },
  );
  if (run.status !== 0) console.error(`${run.stdout ?? ''}${run.stderr ?? ''}`.trimEnd());
  started[which] = false;
}

/** The server's two addresses and its authority, each checked to be on this computer. */
function connectionOf(which) {
  const file = path.join(root, servers[which].folder, 'connection.json');
  const written = JSON.parse(readFileSync(file, 'utf8'));
  const owner = onThisComputer(written.ownerUrl);
  const app = onThisComputer(written.appUrl);
  if (owner === undefined || app === undefined || typeof written.caFile !== 'string') {
    console.error(words.notThisComputer(which));
    throw new StepFailed('not-this-computer');
  }
  return {
    ownerUrl: written.ownerUrl,
    owner,
    app,
    caFile: written.caFile,
    ca: readFileSync(written.caFile, 'utf8'),
  };
}

async function asOwner(connection, work) {
  const db = await connectPostgresDriver(connection.ownerUrl, { ca: connection.ca });
  try {
    return await work(db);
  } finally {
    await db.close();
  }
}

/** The copy as the tables' owner sees it (the owner bypasses the fence, so it counts every row). */
async function readCopy(db) {
  const tables = (
    await db.query(
      `select n.nspname || '.' || c.relname as name, format('%I.%I', n.nspname, c.relname) as quoted,
         c.relkind as kind, c.relrowsecurity as rls, c.relforcerowsecurity as forced,
         pg_catalog.pg_get_userbyid(c.relowner) as owner,
         to_jsonb(array(select x::text from unnest(
           coalesce(c.relacl, pg_catalog.acldefault(case when c.relkind = 'S' then 's' else 'r' end::"char", c.relowner))) x)) as acl
       from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
         and n.nspname::text !~ '^pg_' and n.nspname::text <> 'information_schema'
       order by 1`,
    )
  ).rows;
  const policies = (
    await db.query(
      `select schemaname || '.' || tablename as table_name, policyname as name, permissive,
         to_jsonb(roles::text[]) as roles, cmd as command, qual as using, with_check as check
       from pg_catalog.pg_policies`,
    )
  ).rows;
  const ours = `n.nspname::text !~ '^pg_' and n.nspname::text <> 'information_schema'`;
  const tableOf = `join pg_catalog.pg_class c on c.oid = x.rel
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace where ${ours}`;
  // Each table's structure (T-675): constraints (foreign keys included), indexes, the
  // triggers written by us (a foreign key's own are internal), and column defaults. A
  // check's text is compared without its brackets: PostgreSQL prints a restored check
  // with nested ANDs flattened (found by the rehearsal), the same rule in other brackets.
  const structure = (
    await db.query(
      `select n.nspname || '.' || c.relname as table_name, x.text from (
         select conrelid as rel, 'constraint ' || conname || ' ' || case when contype = 'c'
             then regexp_replace(pg_catalog.pg_get_constraintdef(oid), '[()]', '', 'g')
             else pg_catalog.pg_get_constraintdef(oid) end as text
           from pg_catalog.pg_constraint where conrelid <> 0
         union all
         select indrelid, 'index ' || pg_catalog.pg_get_indexdef(indexrelid) from pg_catalog.pg_index
         union all
         select tgrelid, 'trigger ' || pg_catalog.pg_get_triggerdef(oid) from pg_catalog.pg_trigger
           where not tgisinternal
         union all
         select d.adrelid, 'default ' || a.attname || ' ' || pg_catalog.pg_get_expr(d.adbin, d.adrelid)
           from pg_catalog.pg_attrdef d join pg_catalog.pg_attribute a
             on a.attrelid = d.adrelid and a.attnum = d.adnum
       ) x ${tableOf}`,
    )
  ).rows;
  // Every column's own grants (pg_attribute.attacl), such as one column's update right.
  const columnAcl = (
    await db.query(
      `select n.nspname || '.' || c.relname as table_name, x.text from (
         select a.attrelid as rel, 'column ' || a.attname || ' ' || g::text as text
           from pg_catalog.pg_attribute a, unnest(a.attacl) g
           where a.attnum > 0 and not a.attisdropped and a.attacl is not null
       ) x ${tableOf}`,
    )
  ).rows;
  const textsOf = (rows, name) => rows.filter((r) => r.table_name === name).map((r) => r.text);
  const counted = [];
  for (const t of tables) {
    let rows;
    if (t.kind === 'r' || t.kind === 'p') {
      try {
        rows = (await db.query(`select count(*)::int as n from ${t.quoted}`)).rows[0].n;
      } catch (error) {
        rows = `cannot be read (${codeOf(error)})`;
      }
    }
    counted.push({
      name: t.name,
      kind: t.kind,
      rows,
      rowSecurity: t.rls,
      forced: t.forced,
      owner: t.owner,
      acl: t.acl,
      columnAcl: textsOf(columnAcl, t.name),
      structure: textsOf(structure, t.name),
      policies: policies.filter((p) => p.table_name === t.name),
    });
  }
  const schemas = (
    await db.query(
      `select nspname as name, pg_catalog.pg_get_userbyid(nspowner) as owner,
         to_jsonb(array(select x::text from unnest(
           coalesce(nspacl, pg_catalog.acldefault('n', nspowner))) x)) as acl
       from pg_catalog.pg_namespace
       where nspname::text !~ '^pg_' and nspname::text <> 'information_schema' order by 1`,
    )
  ).rows;
  const functions = (
    await db.query(
      `select n.nspname as schema, p.oid::regprocedure::text as name,
         pg_catalog.pg_get_userbyid(p.proowner) as owner, p.prosecdef as definer,
         case when p.prokind = 'a' then null else md5(pg_catalog.pg_get_functiondef(p.oid)) end as body,
         to_jsonb(array(select x::text from unnest(
           coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) x)) as acl
       from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname::text !~ '^pg_' and n.nspname::text <> 'information_schema' order by 2`,
    )
  ).rows;
  // Each sequence's value and whether it was used (is_called), read from the sequence.
  const sequences = [];
  for (const q of (
    await db.query(
      `select schemaname || '.' || sequencename as name, format('%I.%I', schemaname, sequencename) as quoted
       from pg_catalog.pg_sequences order by 1`,
    )
  ).rows) {
    const read = (await db.query(`select last_value::text as v, is_called from ${q.quoted}`))
      .rows[0];
    sequences.push({ name: q.name, last: `${read.v}, ${read.is_called ? 'used' : 'unused'}` });
  }
  const memberships = (
    await db.query(
      `select m.roleid::regrole::text as role, m.member::regrole::text as member,
         m.admin_option as admin, m.inherit_option as inherit, m.set_option as set
       from pg_catalog.pg_auth_members m
       where m.roleid::regrole::text !~ '^pg_' and m.member::regrole::text !~ '^pg_'`,
    )
  ).rows;
  const defaultRights = (
    await db.query(
      `select pg_catalog.pg_get_userbyid(defaclrole) || ' ' || coalesce(defaclnamespace::regnamespace::text, '*')
         || ' ' || defaclobjtype::text || ' ' || defaclacl::text as text
       from pg_catalog.pg_default_acl`,
    )
  ).rows.map((r) => r.text);
  // Every role's attributes (never a password), Supabase's own and the server's included.
  const roles = (
    await db.query(
      `select concat_ws(' ', rolname, case when rolcanlogin then 'login' else 'nologin' end,
         case when rolsuper then 'superuser' end, case when rolinherit then 'inherit' end,
         case when rolcreaterole then 'createrole' end, case when rolcreatedb then 'createdb' end,
         case when rolreplication then 'replication' end, case when rolbypassrls then 'bypassrls' end,
         'connections ' || rolconnlimit) as text
       from pg_catalog.pg_roles where rolname !~ '^pg_'`,
    )
  ).rows.map((r) => r.text);
  return { tables: counted, schemas, functions, sequences, memberships, defaultRights, roles };
}

/** Runs one of PostgreSQL's own programs with only the settings it is given. */
function program(bin, name, args, connection, parts) {
  try {
    return execFileSync(path.join(bin, name), args, {
      cwd: root,
      env: programEnv(process.env, { password: parts.password, caFile: connection.caFile }),
      encoding: 'utf8',
      stdio: 'pipe',
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    throw new StepFailed(
      `${name} exit ${error.status ?? 'none'}`,
      `${error.stdout ?? ''}${error.stderr ?? ''}`,
    );
  }
}

async function rehearse(options, bin) {
  const work = path.join(root, workFolder);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const dumpFile = path.join(work, 'league_platform.dump');
  const listFile = path.join(work, 'restore.list');

  await step('from', () => startServer('from'));
  const from = connectionOf('from');
  await step('prepare', () =>
    asOwner(from, async (db) => {
      for (const statement of hostedApiRolesStatements) await db.exec(statement);
      const run = await applyMigrations(db);
      if (!run.ok) throw new StepFailed(run.error.code);
      for (const statement of appLoginStatements(from.app.password)) await db.exec(statement);
    }),
  );
  await step('seed', () =>
    asOwner(from, (db) =>
      makeEveryTableWorld(db, `restore${randomBytes(3).toString('hex')}`, {
        leagues: new Set(),
        accounts: new Set(),
        profiles: new Set(),
      }),
    ),
  );
  const before = await step('before', () => asOwner(from, readCopy));
  const notMade = rolesNotMadeFirst(before, from.owner.user);
  if (notMade.length > 0) {
    console.error(words.rolesMissing(notMade));
    return 1;
  }
  const notListed = schemasNotListed(before);
  if (notListed.length > 0) {
    console.error(words.schemasMissing(notListed));
    return 1;
  }
  await step('dump', () =>
    program(
      bin,
      'pg_dump',
      [...connectionArgs(from.owner), ...schemaArgs(), '--format', 'custom', '--file', dumpFile],
      from,
      from.owner,
    ),
  );

  await step('to', () => startServer('to'));
  const to = connectionOf('to');
  await step('roles', () =>
    asOwner(to, async (db) => {
      for (const statement of hostedApiRolesStatements) await db.exec(statement);
      for (const statement of rolesStatements(to.app.password)) await db.exec(statement);
    }),
  );
  await step('restore', async () => {
    let list = withoutPublicSchema(program(bin, 'pg_restore', ['--list', dumpFile], to, to.owner));
    if (options.leaveOut !== undefined) {
      const cut = withoutTableData(list, options.leaveOut);
      if ('problem' in cut) throw new StepFailed(cut.problem);
      console.log(words.leavingOut(options.leaveOut));
      list = cut.list;
    }
    writeFileSync(listFile, list);
    await asOwner(to, (db) => db.exec(aroundTheRestore.before));
    try {
      program(
        bin,
        'pg_restore',
        [
          ...connectionArgs(to.owner),
          '--single-transaction',
          '--exit-on-error',
          '--use-list',
          listFile,
          dumpFile,
        ],
        to,
        to.owner,
      );
    } finally {
      await asOwner(to, (db) => db.exec(aroundTheRestore.after));
    }
    await asOwner(to, async (db) => {
      for (const statement of afterTheRestore) await db.exec(statement);
    });
  });

  const after = await step('after', () => asOwner(to, readCopy));
  const results = compareCopies(before, after);
  for (const result of results) console.log(lineFor(result));
  const different = results.filter((r) => !r.same).length;
  console.log(words.summary(results.length - different, different));
  console.log(words.totals(totalsOf(before), totalsOf(after)));

  console.log(words.doing.check);
  const check = spawnSync(
    process.execPath,
    [
      '--disable-warning=ExperimentalWarning',
      'scripts/check-real-database.mjs',
      '--folder',
      servers.to.folder,
    ],
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600_000 },
  );
  const checkOutput = `${check.stdout ?? ''}${check.stderr ?? ''}`.trimEnd();
  for (const line of checkOutput.split('\n')) console.log(`  check: ${line}`);
  const checkCode = check.status ?? 2;
  console.log(words.checkResult(checkCode));
  return exitCodeFor(results, checkCode);
}

/** Stops what was started and removes the dump; at the end, or on Ctrl-C or SIGTERM. */
function cleanUp() {
  console.log(words.stopping);
  stopServer('to');
  stopServer('from');
  rmSync(path.join(root, workFolder), { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    cleanUp();
    process.exit(2);
  });

async function main() {
  const options = readOptions(process.argv.slice(2));
  if ('problems' in options) {
    for (const line of options.problems) console.error(line);
    return 2;
  }
  if (options.help) {
    for (const line of words.usage) console.log(line);
    return 0;
  }
  const found = findPostgres({
    env: process.env,
    platform: process.platform,
    exists: (file) => existsSync(file),
    versionsIn: (folder) => {
      try {
        return readdirSync(folder);
      } catch {
        return [];
      }
    },
  });
  if (!found.ok) {
    console.error(words.noPostgres);
    return 2;
  }
  if (!['pg_dump', 'pg_restore'].every((name) => existsSync(path.join(found.bin, name)))) {
    console.error(words.noPrograms(found.bin));
    return 2;
  }
  let code;
  try {
    code = await rehearse(options, found.bin);
  } catch {
    code = 2;
  } finally {
    cleanUp();
  }
  console.log(code === 0 ? words.passed : words.failed);
  return code;
}

process.exitCode = await main();
