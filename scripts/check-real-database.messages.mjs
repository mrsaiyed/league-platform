// The words of `npm run check:real-database` (step 2.208). None repeats an address or a login.
export const usage = [
  'Use: npm run check:real-database [-- --hosted]',
  '',
  'Runs the database checks of the supervised session (step 2.93) that need only a',
  'database, one line each (PASS or FAIL), as the app’s own login, every made-up row made',
  'inside a transaction that is rolled back. Exit code 1 on any failure.',
  '',
  'Without --hosted: the throw-away PostgreSQL on this computer',
  '(node scripts/real-postgres.mjs start).',
  '  --hosted   a hosted database, only at a terminal, under the same guard and rules as',
  '             npm run league:make -- --hosted (MIGRATION_DATABASE_URL and',
  '             PLATFORM_DATABASE_URL given for this one command, the certificate checked).',
];
export const badOption = 'Unknown option. Run with --help for the options.';
export const noPlantWhenHosted =
  'A planted fault is for this computer’s throw-away PostgreSQL only, never with --hosted.';
export const noLocalServer =
  'No throw-away PostgreSQL is running on this computer. Start one with `node scripts/real-postgres.mjs start`.';
export const localNotPlain =
  'The throw-away PostgreSQL’s connection file does not name two plain addresses on localhost.';
export const localPlace = 'the throw-away PostgreSQL on this computer';
export const checking = (place) => `Checking ${place}.`;
export const checkBeforeAnswering = (place) => [
  `This connects to the hosted database at ${place}.`,
  'Every row it makes is made inside a transaction that is rolled back.',
];
export const confirmHosted = 'Type check to go ahead: ';
export const notConfirmed = 'Nothing was run.';
export const cannotConnect = (code) =>
  `Could not open the database (error ${code}). Nothing was checked.`;
export const plantedLeak =
  'PLANTED: the pool’s league setting is set for the whole connection (a proof run).';
export const summary = ({ passed, notRun, total }) =>
  notRun === 0
    ? `${passed} of ${total} cases passed.`
    : `${passed} of ${total} cases passed; ${notRun} not run on a hosted database.`;
export const notRunHosted =
  'needs made-up rows committed, so it runs on this computer’s throw-away PostgreSQL only';
export const knownGap = (step) => `a known gap, closed by step ${step}`;
