// The two-league harness's cases for the fixtures import (step 2.22, T-65): every query in
// ../queries for it and every command of the same step. Imported by
// isolation-cases.test-helper.ts. The seeded season has an applied import (its draft's one
// change, a score waiting for the upcoming game) and a ready one with a single game. The
// people-and-teams import (step 2.75) is tried on the same rows, and its undo's delete on
// rows arranged as an import makes them.
import {
  applyFixtureImport,
  applyPeopleImport,
  discardFixtureImport,
  discardPeopleImport,
  getFixtureImport,
  getPeopleImport,
  listFixtureImports,
  recordImportedScores,
  startFixtureImport,
  startPeopleImport,
  undoFixtureImport,
  undoPeopleImport,
} from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import type { JobQueue } from '@srleagues/core';
import {
  findImport,
  insertImport,
  erasePeoplePreviews,
  listPastFixtureImports,
  listSeasonNames,
  removeImportedPeople,
  updateImport,
} from '../queries/index.ts';
import { peopleImportStore } from '../stores/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import { harnessNow, type LeagueRecords } from './two-leagues.test-helper.ts';

// Queries -----------------------------------------------------------------------------

registerIsolationCase({
  subject: findImport,
  name: "find the target's applied import",
  run: (scope, target) => findImport(scope, target.importId),
});

registerIsolationCase({
  subject: listPastFixtureImports,
  name: "list the target's season's past fixtures imports",
  run: (scope, target) => listPastFixtureImports(scope, target.seasonId),
});

registerIsolationCase({
  subject: listSeasonNames,
  name: "list the names the target's season's file may use",
  run: (scope, target) => listSeasonNames(scope, target.seasonId),
});

registerIsolationCase({
  subject: insertImport,
  name: "start an import in the target's season",
  run: (scope, target) =>
    insertImport(scope, {
      seasonId: target.seasonId,
      accountId: target.ownerId,
      fileName: 'fixtures.csv',
      report: { version: 1, upload: 'Date,Home,Away' },
    }),
});

registerIsolationCase({
  subject: updateImport,
  name: "save the target's ready import",
  run: (scope, target) =>
    updateImport(
      scope,
      target.readyImportId,
      {
        status: 'failed',
        report: { version: 1, fileProblem: 'The file is empty.', fixtures: [], problems: [] },
      },
      1,
    ),
});

/** Fixed ids of what the target's import made (arranged): people, teams and roster places. */
const made = {
  person: '7a1e0000-0000-4000-8000-000000000001',
  lonePerson: '7a1e0000-0000-4000-8000-000000000002',
  team: '7a1e0000-0000-4000-8000-000000000003',
  loneTeam: '7a1e0000-0000-4000-8000-000000000004',
  entry: '7a1e0000-0000-4000-8000-000000000005',
  readyImport: '7a1e0000-0000-4000-8000-000000000006',
  appliedImport: '7a1e0000-0000-4000-8000-000000000007',
  oldPreview: '7a1e0000-0000-4000-8000-000000000008',
  readingPeople: '7a1e0000-0000-4000-8000-000000000009',
} as const;

/** In the target's league, as an import makes them: a person on a new team, and one of each alone. */
async function importedInTarget(scope: LeagueScope, target: { seasonId: string }) {
  const trx = transactionOf(scope);
  const L = scope.leagueId;
  // Fixed, every column a default would fill from the clock or at random too, so each run's
  // arranged rows are the same as the reading they are judged by.
  const at = new Date(harnessNow).toISOString();
  await sql`insert into people (id, league_id, first_name, last_name, created_at, updated_at)
    values (${made.person}, ${L}, 'Imported', 'Player', ${at}, ${at}),
      (${made.lonePerson}, ${L}, 'Imported', 'Alone', ${at}, ${at})`.execute(trx);
  await sql`insert into teams
      (id, league_id, season_id, slug, name, stats_visibility, lineage_id, created_at, updated_at)
    values
      (${made.team}, ${L}, ${target.seasonId}, 'imported-team', 'Imported Team', 'everyone',
        ${made.team}, ${at}, ${at}),
      (${made.loneTeam}, ${L}, ${target.seasonId}, 'imported-alone', 'Imported Alone', 'everyone',
        ${made.loneTeam}, ${at}, ${at})`.execute(trx);
  await sql`insert into roster_entries (id, league_id, team_id, person_id, role, created_at, updated_at)
    values (${made.entry}, ${L}, ${made.team}, ${made.person}, 'player', ${at}, ${at})`.execute(
    trx,
  );
}

// Each table's delete is tried on its own rows too, so a delete that lost its league is seen
// even where another table's delete would refuse first.
for (const [name, created] of [
  [
    'a person on a new team',
    { personIds: [made.person], teamIds: [made.team], entryIds: [made.entry] },
  ],
  ['a person alone', { personIds: [made.lonePerson], teamIds: [], entryIds: [] }],
  ['a team alone', { personIds: [], teamIds: [made.loneTeam], entryIds: [] }],
  ['a roster place alone', { personIds: [], teamIds: [], entryIds: [made.entry] }],
] as const) {
  registerIsolationCase({
    subject: removeImportedPeople,
    name: `undo the target's import of ${name}`,
    arrange: importedInTarget,
    run: (scope) =>
      removeImportedPeople(scope, {
        version: 1,
        personIds: [...created.personIds],
        teamIds: [...created.teamIds],
        entryIds: [...created.entryIds],
      }),
  });
}

// Step 2.75 fix 1: erasing previews, every one or the old ones, never reaches the target's.
for (const which of ['all', 'older-than-lifetime'] as const) {
  registerIsolationCase({
    subject: erasePeoplePreviews,
    name: `erase the target's people preview (${which})`,
    arrange: (scope, target) => peopleImportsInTarget(scope, target),
    run: (scope) => erasePeoplePreviews(scope, which),
  });
}

// Commands ----------------------------------------------------------------------------

registerCommandCase(startFixtureImport, harnessTx, {
  name: "upload a fixtures file for the target's season",
  input: (target) => ({
    seasonId: target.seasonId,
    fileName: 'fixtures.csv',
    fileText: 'Date,Home,Away\n2027-01-02,A,B',
  }),
});

registerCommandCase(applyFixtureImport, harnessTx, {
  name: "apply the target's ready import",
  input: (target) => ({ importId: target.readyImportId, version: 1 }),
});

registerCommandCase(undoFixtureImport, harnessTx, {
  name: "undo the target's applied import",
  input: (target) => ({ importId: target.importId, version: 1 }),
});

registerCommandCase(recordImportedScores, harnessTx, {
  name: "record the scores of the target's applied import",
  input: (target) => ({ importId: target.importId }),
});

registerCommandCase(getFixtureImport, harnessTx, {
  name: "read the target's ready import",
  input: (target) => ({ importId: target.readyImportId }),
});

registerCommandCase(listFixtureImports, harnessTx, {
  name: "list the past imports of the target's season",
  input: (target) => ({ seasonId: target.seasonId }),
});

registerCommandCase(discardFixtureImport, harnessTx, {
  name: "give up on the target's unread import",
  input: (target) => ({ importId: target.readingImportId }),
});

/** The made rows, a ready people import of one new person, and an applied one that made them. */
async function peopleImportsInTarget(scope: LeagueScope, target: LeagueRecords) {
  await importedInTarget(scope, target);
  const report = {
    version: 1,
    people: true,
    fileProblem: null,
    rows: [
      {
        rowNumber: 2,
        firstName: 'Imported',
        lastName: 'Newcomer',
        birthDate: null,
        teamName: null,
        teamId: null,
        jerseyNumber: null,
        role: 'player',
      },
    ],
    problems: [],
    omittedProblems: 0,
    problemsNote: null,
    warnings: [],
    rowsRead: 1,
    columnsFound: ['First name', 'Last name'],
  };
  const created = {
    version: 1,
    personIds: [made.person],
    teamIds: [made.team],
    entryIds: [made.entry],
  };
  // Made at the harness's own time, fixed (fix 1): a preview is fresh to the harness's clock,
  // and the old one is two days older, so only it is past its lifetime.
  const at = new Date(harnessNow).toISOString();
  const old = new Date(new Date(harnessNow).getTime() - 48 * 60 * 60 * 1000).toISOString();
  await sql`insert into imports (id, league_id, season_id, kind, status, account_id, file_name, report, created, applied_at, created_at, updated_at)
    values (${made.readyImport}, ${scope.leagueId}, ${target.seasonId}, 'people', 'ready', ${target.ownerId}, 'people.csv', ${JSON.stringify(report)}::jsonb, '{"version": 1}'::jsonb, null, ${at}, ${at}),
      (${made.oldPreview}, ${scope.leagueId}, ${target.seasonId}, 'people', 'ready', ${target.ownerId}, 'people.csv', ${JSON.stringify(report)}::jsonb, '{"version": 1}'::jsonb, null, ${old}, ${old}),
      (${made.appliedImport}, ${scope.leagueId}, ${target.seasonId}, 'people', 'applied', ${target.ownerId}, 'people.csv', ${JSON.stringify({ ...report, rows: [] })}::jsonb, ${JSON.stringify(created)}::jsonb, ${at}, ${at}, ${at}),
      (${made.readingPeople}, ${scope.leagueId}, ${target.seasonId}, 'people', 'reading', ${target.ownerId}, 'people.csv', '{"version": 1, "upload": "First name,Last name"}'::jsonb, '{"version": 1}'::jsonb, null, ${at}, ${at})`.execute(
    transactionOf(scope),
  );
}

const peopleImportTx = (scope: LeagueScope, jobs: JobQueue) => ({
  ...harnessTx(scope, jobs),
  peopleImport: peopleImportStore(scope),
});

registerCommandCase(startPeopleImport, harnessTx, {
  name: "upload a people file for the target's season",
  input: (target) => ({
    seasonId: target.seasonId,
    fileName: 'people.csv',
    fileText: 'First name,Last name\nAda,Lovelace',
  }),
});

registerCommandCase(applyPeopleImport, peopleImportTx, {
  name: "apply the target's ready import as people",
  arrange: peopleImportsInTarget,
  input: () => ({
    importId: made.readyImport,
    version: 1,
    shownDuplicates: [],
    duplicates: [],
    agesConfirmed: true,
  }),
});

registerCommandCase(discardPeopleImport, peopleImportTx, {
  name: "give up on the target's unread people import",
  arrange: peopleImportsInTarget,
  input: () => ({ importId: made.readingPeople }),
});

registerCommandCase(undoPeopleImport, peopleImportTx, {
  name: "undo the target's applied import as people",
  arrange: peopleImportsInTarget,
  input: () => ({ importId: made.appliedImport, version: 1 }),
});

registerCommandCase(getPeopleImport, peopleImportTx, {
  name: "read the target's ready import as people",
  arrange: peopleImportsInTarget,
  input: () => ({ importId: made.readyImport }),
});
