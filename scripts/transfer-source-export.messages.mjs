// The words of scripts/transfer-source-export.mjs that are not the transfer's report
// (T-187): how to use it, and why it could not start.

export const usage = [
  "Brings the source league's export into one unpublished league of a local test database (step 2.79).",
  'Without --apply it is a dry run: it changes nothing and says what it would make.',
  '',
  'node scripts/transfer-source-export.mjs --from <folder, or a file such as faraj_data.json> --league <short name> --as <email> [--db <folder> | --hosted] [--apply]',
  '  --from <path>     the export: a folder with one <table>.json per table, or the single hand-over file,',
  '                    faraj_data.json, wherever it is (a Windows path, even in Temp, works)',
  '  --league <name>   the short name of a league made by npm run league:make, still unpublished',
  '  --as <email>      the email of the league account it acts as (its owner or an admin)',
  '  --db <folder>     the local database folder (.local/seed-db by default)',
  '  --hosted          a hosted database instead (the test copy, later the real one): its two',
  '                    logins come only from MIGRATION_DATABASE_URL and PLATFORM_DATABASE_URL set',
  '                    in this terminal, its certificate from MIGRATION_DATABASE_CA',
  '  --apply           make it; running it again changes nothing',
  '  --forfeit-numbers as-old-site|not-counted',
  "                    count the old site's numbers for a game it scored and then ruled a forfeit?",
  '                    as-old-site (the default): brought as played, its numbers counting, its result',
  '                    set to the forfeit by a standings adjustment; not-counted: brought as the',
  '                    forfeit, the old score kept as a note. A later run must give the same answer.',
  '',
  'Made-up data only until the founder runs the real transfer (T-201); the steps are in docs/operations/transfer-faraj-history.md.',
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
  'forfeit-numbers-differ':
    'An earlier run answered "Count the old site\'s numbers?" the other way for these games, so nothing was changed. Run it again with the earlier answer. To change one game by hand: open it in Admin and reopen it (reopening takes off its two standings adjustments for the ruled forfeit and the ruling with them), then record it as played or as a forfeit.',
  'league-has-own-rows':
    'That league already has teams, divisions, people or a season in use that this transfer did not make. The transfer goes only into an empty league (as npm run league:make leaves it) or one only it has filled, so nothing of the league is mixed up with the export. Make a new league for it.',
};
export const forfeitNumbersChoice =
  'Say --forfeit-numbers as-old-site or --forfeit-numbers not-counted.';
export const forfeitQuestionHeading =
  'The export has games the old site scored and then ruled a forfeit:';
export const forfeitQuestionGame = (home, away, homeScore, awayScore) =>
  `- ${shownName(home)} ${homeScore}, ${shownName(away)} ${awayScore}`;
export const forfeitQuestion =
  "Count the old site's numbers for these games? Press Enter or type yes for the old site's way (played, the numbers counting, the forfeit kept as the result); type no to bring each as the forfeit, its numbers not counted: ";
/** The answer as --forfeit-numbers would say it; undefined when it is neither. */
export const forfeitAnswer = (answer) => {
  const said = answer.trim().toLowerCase();
  if (said === '' || said === 'y' || said === 'yes') return 'as-old-site';
  if (said === 'n' || said === 'no') return 'not-counted';
  return undefined;
};
export const forfeitNotUnderstood =
  'Nothing was changed: answer yes or no, or run it again with --forfeit-numbers as-old-site or not-counted.';
export const forfeitNoAnswer = 'Stopped at the question. Nothing was changed.';
export const otherWayGame = (game) => `- ${shownName(game)}`;
export const databaseLine = (folder) => `Database: ${folder}`;
export const hostedDatabaseLine = (where) => `Database: ${where}`;

/** A name read from the database, on one line: control and direction marks shown as spaces. */
const shownName = (value) =>
  String(value).replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ');

/** The words of --hosted (step 2.258), shared with scripts/check-source-totals.mjs. */
export const hosted = {
  hostedAndFolder: 'Say --hosted or --db <folder>, not both.',
  insideProject: (option) =>
    `${option} is inside this project's folder. With --hosted the file and folders it reads or writes stay in folders of your own outside this project: move it there and run this again. Nothing was opened.`,
  switchValue: (name) => `${name} is set to something other than made-up. Nothing was opened.`,
  switchOutsideTests: (name) =>
    `${name} is for the repository's own tests only, and this is not a test run. Unset it (in this terminal: unset ${name}). Nothing was opened.`,
  switchNotLocal: (name) =>
    `${name} holds only for the tests' own server on this computer, and an address here is not on this computer. Nothing was opened.`,
  switchNotTestCertificate: (name) =>
    `${name} holds only with the certificate of the tests' own server (the made-up authority file in .local/pg), and MIGRATION_DATABASE_CA is another file. Nothing was opened.`,
  notInCi:
    'CI is set: an automatic run never opens a hosted database. Run it yourself, at your own terminal. Nothing was opened.',
  needsTerminal:
    'A hosted database needs you at a terminal, to check where it goes and type the league short name. Nothing was opened.',
  tlsRequired:
    'A hosted database is reached only with its certificate checked: set MIGRATION_DATABASE_CA to the certificate file, and leave MIGRATION_DATABASE_SSL unset (or verify). Nothing was opened.',
  leagueLine: (slug) => `League: ${slug}`,
  planHeading: 'What --apply will do (worked out just now by a dry run; nothing was changed yet):',
  leagueInDatabase: (name, slug, status) =>
    `The league in that database: ${shownName(name)}, short name ${slug}, ${status === 'draft' ? 'unpublished (a draft)' : `status ${shownName(status)}`}.`,
  confirmApply:
    'This changes a hosted database. To go ahead, type the league short name shown above: ',
  notApplied: 'Nothing was changed: the answer was not the league short name.',
  noAnswer: 'Nothing was changed: no answer was given.',
  stopped: 'Stopped at the question. Nothing was changed.',
  unexpected: (code) =>
    `Something unexpected went wrong${code === undefined ? '' : ` (code ${code})`}. Run the same command again: a second run finds what the first one made and goes on from there. If it happens again, ask for help.`,
};
