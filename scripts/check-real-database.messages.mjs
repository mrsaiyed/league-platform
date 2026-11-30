// The words of `npm run check:real-database` (step 2.208). None repeats an address or a login.
export const usage = [
  'Use: npm run check:real-database [-- --strict] [-- --hosted]',
  '',
  'Runs the database checks of the supervised session (step 2.93) that need only a',
  'database, one line each as it ends (PASS, FAIL, GAP or NOT RUN). Exit code 1 on any',
  'failure; a known gap (GAP, closed by a later step) fails it only with --strict.',
  '',
  'Without --hosted: the throw-away PostgreSQL on this computer',
  '(node scripts/real-postgres.mjs start). There it also commits made-up leagues of its',
  'own (two with a row in every league table, and those of the cases that need two',
  'sessions to meet), as the tables’ owner and as the app’s login, and removes them all',
  'at the end; a last case names anything it could not remove.',
  '  --strict   a known gap fails the exit code too.',
  '  --folder   another throw-away server’s folder inside .local (default .local/pg), as',
  '             node scripts/real-postgres.mjs start --folder takes; npm run',
  '             rehearse:restore gives the restored copy’s. Never with --hosted.',
  '  --hosted   a hosted database, only at a terminal, under the same guard as',
  '             npm run league:make -- --hosted (MIGRATION_DATABASE_URL and',
  '             PLATFORM_DATABASE_URL given for this one command, the certificate checked).',
  '             It connects ONLY as the app’s own login (PLATFORM_DATABASE_URL), runs only',
  '             the cases marked safe there, each inside a transaction rolled back, and',
  '             commits nothing.',
];
export const badOption = 'Unknown option. Run with --help for the options.';
export const noPlantWhenHosted =
  'A planted fault is for this computer’s throw-away PostgreSQL only, never with --hosted.';
export const noFolderWhenHosted =
  'A folder names a throw-away PostgreSQL on this computer, never with --hosted.';
export const folderNotInLocal =
  'The folder must be a folder of its own inside .local, such as .local/pg-restore-to.';
export const noLocalServer =
  'No throw-away PostgreSQL is running on this computer. Start one with `node scripts/real-postgres.mjs start`.';
export const localNotPlain =
  'The throw-away PostgreSQL’s connection file does not name two plain addresses on localhost.';
export const localPlace = 'the throw-away PostgreSQL on this computer';
export const checking = (place) => `Checking ${place}.`;
export const checkBeforeAnswering = (place) => [
  `This connects to the hosted database at ${place}, as the app’s own login only`,
  '(PLATFORM_DATABASE_URL), never as the tables’ owner. Every row it makes is made inside',
  'a transaction that is rolled back; the cases that commit or need the owner are not run.',
];
export const confirmHosted = 'Type check to go ahead: ';
export const notConfirmed = 'Nothing was run.';
export const cannotConnect = (code) =>
  `Could not open the database (error ${code}). Nothing was checked.`;
export const plantedLeak =
  'PLANTED: the pool’s league setting is set for the whole connection (a proof run).';
export const summary = ({ passed, gaps, notRun, total }) =>
  `${passed} of ${total} cases passed; ${gaps} known gaps; ${notRun} not run on a hosted database.`;
export const notRunHosted =
  'commits made-up rows or needs the tables’ owner, so it runs on this computer’s throw-away PostgreSQL only';
export const knownGap = (step) => `closed by step ${step}`;
export const gapClosed = (step) =>
  `gap closed: take it off the list (scripts/check-real-database-gaps.mjs, step ${step})`;
export const notTodaysAnswer = (step) =>
  `a known gap of step ${step}, but not the answer it gives today`;
export const cannotRemove = 'could not remove what this run committed';
export const stopping = (signal) => `Stopped (${signal}): removing what this run committed.`;
export const removedAfterStop = 'Removed all this run had committed.';
export const leftAfterStop = (left) =>
  `Could not remove all this run committed (${left.join(', ')}); the next run on this computer removes it first.`;
export const cannotRemoveAfterStop = (code) =>
  `Could not remove what this run committed (error ${code}); the next run on this computer removes it first.`;
export const earlierLeftovers = ({ found, left }) =>
  `Left by an earlier run that was stopped: ${found.leagues} leagues, ${found.accounts} accounts, ${found.profiles} profiles; removed first${left.length === 0 ? '' : `, but for ${left.join(', ')}`}.`;
