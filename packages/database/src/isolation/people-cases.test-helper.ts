// The two-league harness's cases for people (step 2.17, T-65): every query in
// ../queries for them and every command of the same step. Imported by
// isolation-cases.test-helper.ts, which registers the rest.
import {
  createPerson,
  getPerson,
  listPeople as listPeopleCommand,
  removePerson,
  setNameRequest,
  updatePerson as updatePersonCommand,
} from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import {
  findLeagueAudience,
  findLeagueContactEmail,
  findLeagueProfile,
  findLeagueSetup,
  findLeagueTexts,
  findLeagueWording,
  findPerson,
  findPersonIsMinor,
  hasRecordedChild,
  hasWalkUpOfUnknownAge,
  lockLeagueRow,
  insertPerson,
  isPersonOnRoster,
  listPeople,
  setPersonBinned,
  updatePerson,
} from '../queries/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { moveOwnLeagueRowLast, setTargetLeagueApart } from './public-schedule-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import type { LeagueRecords } from './two-leagues.test-helper.ts';

// Queries -----------------------------------------------------------------------------

registerIsolationCase({
  subject: findPerson,
  name: "find the target's person, with the sensitive fields",
  run: (scope, target) => findPerson(scope, target.personId, true),
});

registerIsolationCase({
  subject: findPersonIsMinor,
  name: "ask whether the target's person is a child",
  run: (scope, target) => findPersonIsMinor(scope, target.personId),
});

registerIsolationCase({
  subject: listPeople,
  name: "list the scope's people, with the sensitive fields",
  run: (scope) => listPeople(scope, { limit: 50, offset: 0, sensitive: true }),
});

registerIsolationCase({
  subject: insertPerson,
  name: "add a person to the scope's league",
  run: (scope) =>
    insertPerson(scope, {
      firstName: 'Harness',
      lastName: 'Person',
      publicName: null,
      contactEmail: null,
      birthDate: null,
      isMinor: null,
    }),
});

registerIsolationCase({
  subject: updatePerson,
  name: "rename the target's person",
  run: (scope, target) => updatePerson(scope, target.personId, { firstName: 'Harness' }, 1),
});

registerIsolationCase({
  subject: setPersonBinned,
  name: "move the target's former player to the bin",
  run: (scope, target) => setPersonBinned(scope, target.formerPlayerId, true),
});

registerIsolationCase({
  subject: lockLeagueRow,
  name: "hold the scope's league row for the save (T-403), never the target's",
  arrange: setTargetLeagueApart,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return lockLeagueRow(scope);
  },
});

registerIsolationCase({
  subject: findLeagueAudience,
  name: "read who plays in the scope's league",
  arrange: setTargetLeagueApart,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return findLeagueAudience(scope);
  },
});

registerIsolationCase({
  subject: findLeagueSetup,
  name: "read the scope's league's set-up, its row moved after the target's (step 2.269)",
  arrange: setTargetLeagueApart,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return findLeagueSetup(scope);
  },
});

registerIsolationCase({
  subject: findLeagueTexts,
  name: "read the scope's league's own site texts, its row moved after the target's (step 2.285)",
  arrange: async (inTarget: LeagueScope) => {
    // The target's own words name it, so a read that reached its row says so.
    await transactionOf(inTarget)
      .updateTable('leagues')
      .set({ site_about: sql<string>`'About ' || name`, site_show_contact_email: true })
      .where('id', '=', inTarget.leagueId)
      .execute();
  },
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return findLeagueTexts(scope);
  },
});

registerIsolationCase({
  subject: findLeagueWording,
  name: "read the scope's league's own words, its row moved after the target's (step 2.139)",
  arrange: setTargetLeagueApart,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return findLeagueWording(scope);
  },
});

registerIsolationCase({
  subject: findLeagueProfile,
  name: "read the scope's league's profile, its row moved after the target's (step 2.125)",
  arrange: setTargetLeagueApart,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return findLeagueProfile(scope);
  },
});

registerIsolationCase({
  subject: findLeagueContactEmail,
  name: "read how people reach the scope's league, its row moved after the target's",
  // Step 2.224, part 3: each league has its own contact address (the seed's), so a read
  // that lost its `where id = scope.leagueId` meets the target's row first and names it.
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return findLeagueContactEmail(scope);
  },
});

/**
 * In another league's runs, `change` is made to the scope's own people first (in the
 * run's rolled-back transaction, inside a savepoint, where the fence lets it), so only
 * the target's rows could make the answer "yes" and only the query's league filter keeps
 * it "no". In the target's own runs nothing is changed.
 */
async function setOwnPeopleApart(
  scope: LeagueScope,
  target: LeagueRecords,
  change: { readonly is_minor: boolean; readonly birth_date?: null },
  onlyUnknownAge: boolean,
) {
  if (scope.leagueId === target.leagueId) return;
  const trx = transactionOf(scope);
  await sql`savepoint own_people_apart`.execute(trx);
  try {
    let update = trx.updateTable('people').set(change).where('league_id', '=', scope.leagueId);
    if (onlyUnknownAge) {
      update = update.where('birth_date', 'is', null).where('is_minor', 'is', null);
    }
    await update.execute();
    await sql`release savepoint own_people_apart`.execute(trx);
  } catch (error) {
    // Rolled back, then thrown: the case must not go on quietly in a weaker form.
    await sql`rollback to savepoint own_people_apart`.execute(trx);
    throw error;
  }
}

/**
 * Step 2.224, part 3: the scope's own people are marked adults with no birth date, so the
 * target's child (the seed's) is the only one anywhere.
 */
function noChildInOwnLeague(scope: LeagueScope, target: LeagueRecords) {
  return setOwnPeopleApart(scope, target, { is_minor: false, birth_date: null }, false);
}

/**
 * Step 2.146: every league of the harness holds a walk-up of unknown age (`walkUpPersonId`:
 * no date, no tick, a roster place added at a scorer's table). The scope's own people of
 * unknown age are ticked adults, so the target's walk-up is the only one anywhere.
 */
function noWalkUpInOwnLeague(scope: LeagueScope, target: LeagueRecords) {
  return setOwnPeopleApart(scope, target, { is_minor: false }, true);
}

registerIsolationCase({
  subject: hasRecordedChild,
  name: "ask whether anyone in the scope's league is recorded as a child, none of its own",
  run: async (scope, target) => {
    await noChildInOwnLeague(scope, target);
    return hasRecordedChild(scope);
  },
});

registerIsolationCase({
  subject: hasWalkUpOfUnknownAge,
  name: "ask whether anyone in the scope's league is a walk-up with no age (S-136)",
  run: async (scope, target) => {
    await noWalkUpInOwnLeague(scope, target);
    return hasWalkUpOfUnknownAge(scope);
  },
});

registerIsolationCase({
  subject: isPersonOnRoster,
  name: "ask whether the target's person is on a roster",
  run: (scope, target) => isPersonOnRoster(scope, target.personId),
});

// Commands ----------------------------------------------------------------------------

registerCommandCase(createPerson, harnessTx, {
  name: 'add a person',
  input: () => ({ firstName: 'Harness', lastName: 'Person', contactEmail: 'h@example.test' }),
});

// S-109 (step 2.243): recording a child may put the league's "children in full" back;
// only ever the scope's own league's, whatever the target holds.
registerCommandCase(createPerson, harnessTx, {
  name: 'add a child, which may put back the confirmation of its own league only',
  input: () => ({
    firstName: 'Harness',
    lastName: 'Child',
    birthDate: '2015-01-02',
    isMinor: true,
  }),
});

registerCommandCase(updatePersonCommand, harnessTx, {
  name: "record the target's person as a child",
  input: (target) => ({
    personId: target.personId,
    version: 1,
    birthDate: '2015-01-02',
    isMinor: true,
  }),
});

registerCommandCase(getPerson, harnessTx, {
  name: "read the target's person, with the sensitive fields",
  input: (target) => ({ personId: target.personId }),
});

registerCommandCase(updatePersonCommand, harnessTx, {
  name: "rename the target's person",
  input: (target) => ({ personId: target.personId, version: 1, firstName: 'Harness' }),
});

registerCommandCase(setNameRequest, harnessTx, {
  name: "take the target's person's name off public pages",
  input: (target) => ({
    personId: target.personId,
    version: 1,
    showAs: 'removed',
    reason: 'personAsked',
  }),
});

// Initials read the person's age, the league's audience and its name settings (R-25).
registerCommandCase(setNameRequest, harnessTx, {
  name: "show the target's person as initials",
  input: (target) => ({
    personId: target.personId,
    version: 1,
    showAs: 'initials',
    reason: 'guardianAsked',
  }),
});

registerCommandCase(removePerson, harnessTx, {
  name: "move the target's former player to the bin",
  input: (target) => ({ personId: target.formerPlayerId }),
});

registerCommandCase(listPeopleCommand, harnessTx, {
  name: "list the scope's people",
  input: () => ({}),
});
