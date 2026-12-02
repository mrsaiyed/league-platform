// The words of scripts/check-source-totals.mjs that are not the check's report (T-187).

export const usage = [
  "Checks, after a source transfer, every team's record and every player's season totals on the platform against the export, and lists each difference in plain words (step 2.80). It only reads.",
  '',
  'node scripts/check-source-totals.mjs --from <folder, or a file such as faraj_data.json> --league <short name> [--db <folder> | --hosted] [--report <new file name>]',
  '  --from <path>     the export: a folder with one <table>.json per table, or the single hand-over file,',
  '                    faraj_data.json, wherever it is (a Windows path, even in Temp, works)',
  '  --league <name>   the short name of the league the export was transferred into',
  '  --db <folder>     the local database folder (.local/seed-db by default)',
  '  --hosted          a hosted database, reached as npm run transfer:source --hosted reaches it',
  "  --report <name>   also write the report to a new file of this name inside the export's folder (refused if it exists)",
  '',
  'Exit 0 when the platform and the export agree (every difference, if any, explained by what the transfer could not place), 1 when they do not, 2 when it could not run.',
  'Made-up data only until the founder runs the real transfer (T-201).',
].join('\n');

export const missingOption = (name) => `Say --${name}.`;
export const notFound = (path) => `There is nothing at ${path}.`;
export const reportName =
  'The report name must be a plain file name (no folder, not . or ..), made inside the export’s folder.';
export const reportExists = (path) =>
  `${path} is already there, and the report never replaces anything. Choose a new name.`;
export const reportWritten = (path) => `The report was also written to ${path}.`;
export const reportNotWritten = (path) => `The report could not be written to ${path}.`;
export const readStopped =
  'The export could not be read whole (see above), so nothing was checked. Put the export right and run it again.';
export const problems = {
  'address-not-allowed':
    'The database must be a folder on this computer, never an address: the check works on made-up data only.',
  'no-database': 'That folder holds no database. Make the test database first (npm run seed).',
  'league-not-found': 'There is no league with that short name.',
};
export const databaseLine = (folder) => `Database: ${folder}`;
/** The check only reads: running it again is always safe, and changes nothing. */
export const unexpected = (code) =>
  `Something unexpected went wrong while checking${code === undefined ? '' : ` (code ${code})`}. The check only reads: nothing was changed. Run the same check again. If it happens again, ask for help.`;
