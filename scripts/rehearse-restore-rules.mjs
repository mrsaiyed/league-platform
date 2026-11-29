// The rules of `npm run rehearse:restore` (step 2.210, T-154, T-670), kept apart from the
// database so they are tested without one (tests/rehearse-restore-rules.test.mjs): what the
// options mean, that every address is on this computer, the roles and logins made first in
// the empty database (docs/operations/restore-the-database.md, step 3), the restore list
// with one table's rows left out, and how the copy before and the copy after are compared
// and printed. Nothing here connects.
import path from 'node:path';
import { parseArgs } from 'node:util';
import * as words from './rehearse-restore.messages.mjs';

/** The two throw-away servers: the copy that is dumped, and the empty one it is restored into. */
export const servers = {
  from: { folder: path.join('.local', 'pg-restore-from'), port: 54331, bare: false },
  to: { folder: path.join('.local', 'pg-restore-to'), port: 54332, bare: true },
};
/** Where the dump and the restore list are kept while the rehearsal runs. */
export const workFolder = path.join('.local', 'restore-rehearsal');

const tableName = /^(?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*$/;

/** What the person typed: `{ help, leaveOut }` (leaveOut `schema.table` or undefined), or `{ problems }`. */
export function readOptions(argv) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        help: { type: 'boolean', default: false },
        // The done test: one table's rows are left out of the restore, and it must fail by name.
        'leave-out': { type: 'string' },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch {
    return { problems: [words.badOption] };
  }
  const leaveOut = values['leave-out'];
  if (leaveOut !== undefined && !tableName.test(leaveOut))
    return { problems: [words.badTable(leaveOut)] };
  return {
    help: values.help,
    leaveOut:
      leaveOut === undefined ? undefined : leaveOut.includes('.') ? leaveOut : `public.${leaveOut}`,
  };
}

/**
 * The parts of an address the dump and restore programs are given, only when it is plainly
 * on this computer (postgres://, host localhost, nothing after `?`); otherwise undefined,
 * and the rehearsal refuses (it never reaches another computer).
 */
export function onThisComputer(value) {
  if (typeof value !== 'string') return undefined;
  let url;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'postgres:' || url.hostname !== 'localhost' || url.search !== '')
    return undefined;
  const port = url.port === '' ? '5432' : url.port;
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!/^\d+$/.test(port) || database === '' || url.username === '') return undefined;
  return {
    host: 'localhost',
    port,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
  };
}

/**
 * The settings pg_dump and pg_restore run with: this computer's basics and nothing of the
 * shell's own (no PGHOST, PGSERVICE or DATABASE_URL can send them elsewhere), the password
 * for this one program, and the certificate checked against the made-up authority.
 */
export function programEnv(env, { password, caFile }) {
  const keep = ['PATH', 'HOME', 'LANG'];
  const base = Object.fromEntries(keep.filter((k) => env[k]).map((k) => [k, env[k]]));
  return {
    ...base,
    PGPASSWORD: password,
    PGSSLMODE: 'verify-full',
    PGSSLROOTCERT: caFile,
    PGCONNECT_TIMEOUT: '15',
  };
}

/** The connection options for pg_dump or pg_restore, from `onThisComputer`'s parts. */
export const connectionArgs = (parts) => [
  '--host',
  parts.host,
  '--port',
  parts.port,
  '--username',
  parts.user,
  '--dbname',
  parts.database,
  '--no-password',
];

const nologin = 'with nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls';

/**
 * The roles a dump of ours needs before it is restored, made by the tables' owner in the
 * empty database, as the migrations make them (0012, 0005, 0031), and the app's login with
 * a NEW password (a dump carries the grants to these roles, never a role or a password).
 * The page's step 3 says the same statements.
 */
export const rolesMadeFirst = ['app_user', 'sign_in_store', 'queue_owner', 'app_login'];

export function rolesStatements(appPassword) {
  if (!/^[0-9a-f]{32,128}$/.test(appPassword))
    throw new TypeError('A password here must be 32 to 128 hex digits.');
  return [
    `create role app_user ${nologin}`,
    `create role sign_in_store ${nologin}`,
    `create role queue_owner ${nologin}`,
    `create role app_login with login password '${appPassword}'`,
    'grant app_user to app_login',
    'grant sign_in_store to app_login',
  ];
}

/**
 * Giving the job queue's schema back to queue_owner needs the right to SET ROLE to it, as
 * migration 0031 says: the owner grants itself queue_owner for the restore only, with SET
 * and without INHERIT, and revokes it after.
 */
export const aroundTheRestore = {
  before: 'grant queue_owner to current_user with set true, inherit false',
  after: 'revoke queue_owner from current_user',
};

/**
 * The schemas a dump of ours takes, by name, as the page's step 2 says: on Supabase the
 * same database also holds Supabase's own (auth, storage and others), which are never
 * dumped or restored by us. `pgboss` is the job queue's (waiting jobs).
 */
export const ourSchemas = [
  'public',
  'sign_in',
  'platform',
  'kept_emails',
  'migration_log',
  'pgboss',
];

/** Schemas the copy before holds that the page's list does not name. */
export const schemasNotListed = (snapshot) =>
  snapshot.schemas.map((s) => s.name).filter((name) => !ourSchemas.includes(name));

/** pg_dump's options for exactly those schemas. */
export const schemaArgs = () => ourSchemas.flatMap((name) => ['--schema', name]);

/**
 * What a dump that names its schemas does not carry, put back by the owner after the
 * restore (the page's step 6): the owner's own default right that a new function is not
 * runnable by everyone (migration 0005), which belongs to no schema. Without it the
 * rehearsal finds "DIFFERENT default-rights".
 */
export const afterTheRestore = ['alter default privileges revoke execute on functions from public'];

/** Roles that come with every PostgreSQL (and Supabase), or are the tables' owner. */
const builtIn = (role, owner) => role === owner || role === 'PUBLIC' || role.startsWith('pg_');

/** The grantee and grantor of one ACL item as PostgreSQL prints it (`grantee=privs/grantor`). */
export function aclRoles(item) {
  const match = /^(.*)=[a-zA-Z*]*\/(.*)$/.exec(item);
  if (match === null) return [];
  const unquote = (name) => name.replace(/^"(.*)"$/, '$1').replace(/""/g, '"');
  return [match[1] === '' ? 'PUBLIC' : unquote(match[1]), unquote(match[2])];
}

/** Every role the copy before names (owners, grants, policies, memberships), but the built-in ones. */
export function rolesNamedIn(snapshot, owner) {
  const named = new Set();
  const acl = (items) => {
    for (const item of items) for (const role of aclRoles(item)) named.add(role);
  };
  for (const t of snapshot.tables) {
    named.add(t.owner);
    acl(t.acl);
    // pg_policies names everyone `public` (lower case), as a policy written `to public` is.
    for (const p of t.policies)
      for (const role of p.roles) named.add(role === 'public' ? 'PUBLIC' : role);
  }
  for (const s of snapshot.schemas) {
    named.add(s.owner);
    acl(s.acl);
  }
  for (const f of snapshot.functions) {
    named.add(f.owner);
    acl(f.acl);
  }
  for (const m of snapshot.memberships) {
    named.add(m.role);
    named.add(m.member);
  }
  return [...named].filter((role) => !builtIn(role, owner)).sort();
}

/** Roles the copy before names that the page's list does not make first. */
export const rolesNotMadeFirst = (snapshot, owner) =>
  rolesNamedIn(snapshot, owner).filter((role) => !rolesMadeFirst.includes(role));

/**
 * The restore list (`pg_restore --list`) without the entry that makes the schema `public`:
 * every new database has it already (a dump that names its schemas carries it, and the
 * restore would stop at "schema public already exists"). Its grants stay in the list.
 */
export function withoutPublicSchema(listText) {
  return listText
    .split('\n')
    .filter((line) => !/^\d+; \d+ \d+ SCHEMA - public /.test(line))
    .join('\n');
}

/**
 * The restore list (`pg_restore --list`) without the rows of `table` (`schema.table`):
 * `{ list }`, or `{ problem }` when the list has no rows of that table to leave out.
 */
export function withoutTableData(listText, table) {
  const [schema, name] = table.split('.');
  const lines = listText.split('\n');
  const kept = lines.filter((line) => {
    const entry = /^\d+; \d+ \d+ TABLE DATA (\S+) (\S+) /.exec(line);
    return !(entry !== null && entry[1] === schema && entry[2] === name);
  });
  if (kept.length === lines.length) return { problem: words.noSuchTableData(table) };
  return { list: kept.join('\n') };
}

const sorted = (items) => [...items].sort();
const keyed = (items, key) => new Map(items.map((item) => [key(item), item]));
const policyText = (p) =>
  `${p.name} ${p.permissive} ${p.command} to ${sorted(p.roles).join(',')} using (${p.using ?? ''}) check (${p.check ?? ''})`;
const fenceOf = (t) =>
  t === undefined
    ? ['(no table)']
    : [
        `row security ${t.rowSecurity ? 'on' : 'off'}`,
        `forced ${t.forced ? 'yes' : 'no'}`,
        ...sorted(t.policies.map(policyText)),
      ];
const fenceSummary = (t) =>
  t === undefined
    ? undefined
    : `row security ${t.rowSecurity ? 'on' : 'off'}, forced ${t.forced ? 'yes' : 'no'}, ${t.policies.length} policies`;
const grantsSummary = (o) =>
  o === undefined ? undefined : `owner ${o.owner}; ${sorted(o.acl).join(' ')}`;
const grantsOf = (o) => (o === undefined ? ['(none)'] : [`owner ${o.owner}`, ...sorted(o.acl)]);
const functionText = (f) =>
  `${f.name} owner ${f.owner}${f.definer ? ' definer' : ''} ${sorted(f.acl).join(' ')}`;
const membershipText = (m) =>
  `${m.member} in ${m.role}${m.admin ? ' admin' : ''}${m.inherit ? ' inherit' : ''}${m.set ? ' set' : ''}`;

/** One comparison: a value, or a list of texts compared as sets. */
function compared(kind, name, before, after, summary = undefined) {
  if (Array.isArray(before) || Array.isArray(after)) {
    const b = new Set(before ?? []);
    const a = new Set(after ?? []);
    const onlyBefore = [...b].filter((x) => !a.has(x));
    const onlyAfter = [...a].filter((x) => !b.has(x));
    return {
      kind,
      name,
      same: onlyBefore.length === 0 && onlyAfter.length === 0,
      count: b.size,
      summary,
      onlyBefore,
      onlyAfter,
    };
  }
  return { kind, name, same: before === after, before, after };
}

/**
 * Every comparison of the copy before with the copy after, in a fixed order: for each
 * table its rows, its fence (row security on and forced, every policy) and its grants
 * (owner and every right); then each schema's grants, each schema's functions (owner,
 * security definer, rights), each sequence's value, the role memberships and the default
 * rights. A table, schema or sequence on one side only is a difference by its name.
 */
export function compareCopies(before, after) {
  const results = [];
  const bTables = keyed(before.tables, (t) => t.name);
  const aTables = keyed(after.tables, (t) => t.name);
  for (const name of sorted(new Set([...bTables.keys(), ...aTables.keys()]))) {
    const b = bTables.get(name);
    const a = aTables.get(name);
    if (b?.rows !== undefined || a?.rows !== undefined)
      results.push(compared('rows', name, b?.rows ?? '(no table)', a?.rows ?? '(no table)'));
    results.push(compared('fence', name, fenceOf(b), fenceOf(a), fenceSummary(b)));
    results.push(compared('grants', name, grantsOf(b), grantsOf(a), grantsSummary(b)));
  }
  const bSchemas = keyed(before.schemas, (s) => s.name);
  const aSchemas = keyed(after.schemas, (s) => s.name);
  const schemaNames = sorted(new Set([...bSchemas.keys(), ...aSchemas.keys()]));
  for (const name of schemaNames)
    results.push(
      compared('schema', name, grantsOf(bSchemas.get(name)), grantsOf(aSchemas.get(name))),
    );
  const functionsIn = (copy, schema) =>
    copy.functions.filter((f) => f.schema === schema).map(functionText);
  for (const name of schemaNames) {
    const b = functionsIn(before, name);
    const a = functionsIn(after, name);
    if (b.length > 0 || a.length > 0) results.push(compared('functions', name, b, a));
  }
  const bSeq = keyed(before.sequences, (s) => s.name);
  const aSeq = keyed(after.sequences, (s) => s.name);
  for (const name of sorted(new Set([...bSeq.keys(), ...aSeq.keys()])))
    results.push(
      compared(
        'sequence',
        name,
        bSeq.get(name)?.last ?? '(no sequence)',
        aSeq.get(name)?.last ?? '(no sequence)',
      ),
    );
  results.push(
    compared(
      'memberships',
      'roles',
      before.memberships.map(membershipText),
      after.memberships.map(membershipText),
    ),
  );
  results.push(compared('default-rights', 'all', before.defaultRights, after.defaultRights));
  return results;
}

/** The line printed for one comparison. */
export function lineFor(result) {
  const head = `${result.same ? 'SAME' : 'DIFFERENT'} ${result.kind} ${result.name}`;
  if ('count' in result) {
    if (result.same) return `${head}: ${result.summary ?? result.count}`;
    const parts = [];
    if (result.onlyBefore.length > 0) parts.push(`only before: ${result.onlyBefore.join('; ')}`);
    if (result.onlyAfter.length > 0) parts.push(`only after: ${result.onlyAfter.join('; ')}`);
    return `${head}: ${parts.join(' | ')}`;
  }
  return result.same
    ? `${head}: ${result.before}`
    : `${head}: ${result.before} before, ${result.after} after`;
}

/** The tables and rows of one copy, for the page's dated line. */
export function totalsOf(snapshot) {
  const counted = snapshot.tables.filter((t) => typeof t.rows === 'number');
  return { tables: counted.length, rows: counted.reduce((sum, t) => sum + t.rows, 0) };
}

/** 0 only when every comparison is the same and the fence check passed; 1 otherwise. */
export const exitCodeFor = (results, checkExitCode) =>
  results.every((r) => r.same) && checkExitCode === 0 ? 0 : 1;
