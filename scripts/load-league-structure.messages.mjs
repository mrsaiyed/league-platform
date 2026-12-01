// The words of scripts/load-league-structure.mjs (step 2.271, T-187): how to use it, the
// plan, the report, and why it could not start.

export const usage = [
  'Makes a league’s districts and member schools from a file kept outside this project',
  '(step 2.271): each district a division of the league’s current season, each school a',
  'team in it, through the product’s own commands. Shows what it would make and changes',
  'nothing unless --apply is given. Safe to run again: it makes only what is not there.',
  '',
  'npm run league:structure -- --from <file> --league <short name> --as <email>',
  '  --from <file>      the structure file (JSON), kept outside this project',
  '  --league <name>    the league’s short name',
  '  --as <email>       the league’s owner or an admin, whom it acts as',
  '  --db <folder>      the local database folder (default .local/seed-db)',
  '  --hosted           the hosted database the website reads instead (the test copy, later',
  '                     the real one): its two logins from this terminal only, as for',
  '                     transfer:source --hosted; with --apply it shows the plan first, then',
  '                     asks you to type the league short name',
  '  --apply            make it (without it, nothing is changed)',
].join('\n');

export const missingOption = (name) => `Missing --${name}.`;

export const problems = {
  'address-not-allowed':
    'With --db the database must be a folder on this computer, not an address. A hosted database is reached only with --hosted.',
  'no-database': 'There is no database in that folder. Make one with `npm run seed`.',
  'file-missing': 'There is no structure file there.',
  'file-not-json': 'The structure file is not JSON: check its commas, quotes and brackets.',
  'file-wrong-shape':
    'The structure file is not in the expected shape (districts, each with a name and a list of schools).',
  'file-names-twice': 'The structure file names the same district or school twice.',
  'league-not-found': 'There is no league with that short name in this database.',
  'no-current-season':
    'The league has no current season yet. Open the league’s admin home and finish its set-up first.',
  'account-not-found': 'There is no account with that email in this database.',
  'not-allowed':
    'That account may not do this in this league: it must be the league’s owner or an admin for the whole league. Nothing was changed.',
};

export const where = (place) => `First wrong place: ${place}`;
export const named = (name) => `Named twice: ${name}`;

export const season = (name) => `Season: ${name}`;
export const district = (name, there) =>
  there ? `District ${name}: already there, left as it is.` : `District ${name}: would make.`;
export const school = (name, there) =>
  there ? `  ${name}: already there, left as it is.` : `  ${name}: would make.`;
export const dryRunDone = 'Nothing was changed. Run it again with --apply to make it.';
export const made = (districts, schools) => `Made ${districts} districts and ${schools} schools.`;
export const refusedTitle = 'Not made:';
export const refused = (name, code) =>
  code === 'skipped'
    ? `  ${name}: its district was not made, so it was not tried.`
    : `  ${name}: refused (${code}).`;
export const allDone = 'Everything in the file is in the league.';
export const databaseLine = (folder) => `Database folder: ${folder}`;
export const hostedPlanHeading =
  'What --apply will make (worked out just now by a dry run; nothing was changed yet):';
