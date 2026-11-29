// The words of scripts/transfer-source-export.mjs that are not the transfer's report
// (T-187): how to use it, and why it could not start.

export const usage = [
  "Brings the source league's export into one unpublished league of a local test database (step 2.79).",
  'Without --apply it is a dry run: it changes nothing and says what it would make.',
  '',
  'node scripts/transfer-source-export.mjs --from <folder or hand_over.json> --league <short name> --as <email> [--db <folder>] [--apply]',
  '  --from <path>     the export: a folder with one <table>.json per table, or the single hand-over file',
  '  --league <name>   the short name of a league made by npm run league:make, still unpublished',
  '  --as <email>      the email of the league account it acts as (its owner or an admin)',
  '  --db <folder>     the local database folder (.local/seed-db by default)',
  '  --apply           make it; running it again changes nothing',
  '',
  'Made-up data only until the founder runs the real transfer (T-201).',
].join('\n');

export const missingOption = (name) => `Say --${name}.`;
export const notFound = (path) => `There is nothing at ${path}.`;
export const readStopped =
  'The export could not be read whole (see above), so nothing was transferred. Put the export right and run it again.';
export const problems = {
  'address-not-allowed':
    'The database must be a folder on this computer, never an address: the transfer works on made-up data only.',
  'no-database': 'That folder holds no database. Make the test database first (npm run seed).',
  'league-not-found': 'There is no league with that short name.',
  'account-not-found': 'There is no account with that email.',
  'league-published':
    'That league is published (or was published while the transfer ran: it stopped there). The transfer goes only into a league nobody can see yet.',
  'league-has-own-rows':
    'That league already has teams, divisions, people or a season in use that this transfer did not make. The transfer goes only into an empty league (as npm run league:make leaves it) or one only it has filled, so nothing of the league is mixed up with the export. Make a new league for it.',
};
export const databaseLine = (folder) => `Database: ${folder}`;
