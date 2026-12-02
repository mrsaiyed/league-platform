/**
 * Where the fixtures template is served (step 2.144, P3 "Spreadsheet import"): an empty CSV
 * whose first row names the columns the import reads. It is the same file the demo-shaped
 * seed league's import fills in (step 2.59): `template.test.ts` holds the two together. It
 * names no league, so it is one file for every league, outside the league addresses.
 */
export const fixturesTemplatePath = '/fixtures-template.csv';

/** Where the people-and-teams template is served (step 2.75): an empty CSV of its columns. */
export const peopleTemplatePath = '/people-template.csv';
