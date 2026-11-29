// The words of `npm run rehearse:restore` (step 2.210). None repeats an address or a password.
export const page = 'docs/operations/restore-the-database.md';
export const usage = [
  'Use: npm run rehearse:restore [-- --leave-out <schema.table>]',
  '',
  'Rehearses docs/operations/restore-the-database.md on this computer, with made-up data',
  'only: a throw-away PostgreSQL holding the two made-up leagues of the two-league seed',
  '(a row in every league table) is dumped as the tables’ owner; a second, empty one (as a',
  'new Supabase project is) gets the roles and logins first, with a new password, and the',
  'dump is restored into it. Then every table’s rows, the fence (row security, forced, every',
  'policy), the grants, the structure, the functions, the sequences and the roles are compared,',
  'one line each, and npm run check:real-database runs against the restored copy.',
  'Exit code 0 when everything is the same and that check passes; 1 on any difference;',
  '2 when it could not run. It never reaches another computer.',
  '  --leave-out   leaves one table’s rows out of the restore (the done test: the',
  '                rehearsal must then fail, naming that table).',
];
export const badOption = 'Unknown option. Run with --help for the options.';
export const badTable = (value) =>
  `--leave-out takes a table's name such as public.games, not "${value}".`;
export const noSuchTableData = (table) =>
  `The dump holds no rows of ${table} to leave out: name a table that has rows.`;
export const notThisComputer = (which) =>
  `FAILED: the ${which} server's connection file does not name a plain address on this computer, so nothing was dumped or restored.`;
export const noPrograms = (bin) =>
  `FAILED: pg_dump and pg_restore were not found next to this computer's PostgreSQL (${bin}).`;
export const noPostgres =
  'FAILED: no PostgreSQL was found on this computer (see docs/operations/real-postgres.md).';
export const notStarted = (which) =>
  `FAILED: the ${which} throw-away PostgreSQL did not start (is one already running there? Stop it with node scripts/real-postgres.mjs stop --folder <its folder>).`;
export const rolesMissing = (roles) =>
  `FAILED: the copy names roles the page does not make first: ${roles.join(', ')}. Add them to step 3 of ${page} and to rolesMadeFirst.`;
export const schemasMissing = (schemas) =>
  `FAILED: the copy holds schemas the page does not dump: ${schemas.join(', ')}. Add them to step 2 of ${page} and to ourSchemas.`;
export const leavingOut = (table) => `Leaving the rows of ${table} out of the restore, as asked.`;
export const doing = {
  from: 'Starting the copy to dump: a throw-away PostgreSQL, bare, as a new Supabase project is.',
  prepare:
    'Giving it Supabase’s own roles and their default rights, then every migration and the app’s login.',
  seed: 'Loading the two made-up leagues (a row in every league table), as the tables’ owner.',
  before: 'Reading the copy before: every table’s rows, the fence, the grants.',
  dump: 'Dumping it as the tables’ owner (pg_dump, custom format).',
  to: 'Starting the empty server to restore into (bare, as a new Supabase project is).',
  roles:
    'Making Supabase’s own roles (as a new project has them), then ours and the logins, the app’s login with a new password.',
  restore:
    'Restoring the dump as the tables’ owner (pg_restore, one transaction), then taking back Supabase’s roles’ rights.',
  after: 'Reading the copy after, and comparing:',
  check: 'Running npm run check:real-database against the restored copy:',
};
export const stepFailed = (step, code) => `FAILED at "${step}": ${code}.`;
export const outputTail = 'The program’s last lines:';
export const totals = (before, after) =>
  `Rows: ${before.rows} in ${before.tables} tables before, ${after.rows} in ${after.tables} tables after.`;
export const summary = (same, different) =>
  different === 0
    ? `${same} comparisons, all the same.`
    : `${same + different} comparisons, ${different} DIFFERENT.`;
export const checkResult = (code) =>
  code === 0
    ? 'The fence check on the restored copy passed.'
    : `The fence check on the restored copy FAILED (exit code ${code}).`;
export const passed = 'PASSED: the restore rehearsal brought everything back.';
export const failed = 'FAILED: the restore rehearsal did not bring everything back (see above).';
export const stopping = 'Stopping the two throw-away servers and removing the dump.';
