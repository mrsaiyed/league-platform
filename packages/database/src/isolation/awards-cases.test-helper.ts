// The two-league harness's cases for awards (step 2.282, T-65): every awards query in
// ../queries, the content store and the content module's three commands, run in one league
// against the other's ids. Imported by isolation-cases.test-helper.ts.
import {
  addAwardType as addAwardTypeCommand,
  changeAward,
  giveAward,
  readSeasonAwards,
  removeAward,
  removeAwardType as removeAwardTypeCommand,
  bringTransferredAwards,
  readAwards,
  renameAwardType,
  clearAwardNote,
  sourceTransferId,
} from '@srleagues/core';
import {
  addAwardType,
  awardTypeInUse,
  findGivenAward,
  insertGivenAward,
  listAwardChoices,
  listGivenAwards,
  markAwardRemoved,
  removeAwardType,
  updateAwardWinner,
  clearAwardNote as clearAwardNoteQuery,
  findAwardType,
  insertAward,
  insertAwardType,
  listAwardTypes,
  listKeptAwardNotes,
  listSeasonAwards,
  seasonHoldsAll,
  seasonNotBinned,
  updateAwardTypeName,
} from '../queries/index.ts';
import { transactionOf } from '../db/transaction-scope.ts';
import { givenAwardOf, givenAwards } from '../queries/given-award-select.ts';
import { contentStore } from '../stores/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import { twoLeaguesAwardKey } from './two-leagues.test-helper.ts';

registerIsolationCase({
  subject: listSeasonAwards,
  name: "list the target season's awards for its public page",
  run: (scope, target) => listSeasonAwards(scope, target.seasonId),
});

registerIsolationCase({
  subject: listAwardTypes,
  name: "list the scope's league's award types",
  run: (scope) => listAwardTypes(scope),
});

registerIsolationCase({
  subject: listKeptAwardNotes,
  name: "list the scope's league's kept award notes",
  run: (scope) => listKeptAwardNotes(scope),
});

registerIsolationCase({
  subject: findAwardType,
  name: "find the target's award type",
  run: (scope, target) => findAwardType(scope, target.awardTypeId),
});

registerIsolationCase({
  subject: updateAwardTypeName,
  name: "rename the target's award type",
  run: (scope, target) => updateAwardTypeName(scope, target.awardTypeId, 'Renamed', 1),
});

registerIsolationCase({
  subject: insertAwardType,
  name: "add an award type with the target's award type id",
  run: (scope, target) =>
    insertAwardType(scope, {
      id: target.awardTypeId,
      name: 'Made-up award',
      sourceKey: 'mvp',
      sortOrder: 0,
      cadence: 'season',
    }),
});

registerIsolationCase({
  subject: insertAward,
  name: "give an award on the target's season, round, type and person",
  run: async (scope, target) =>
    insertAward(scope, {
      id: await sourceTransferId(scope.leagueId, 'award', 'made-up/1/mvp'),
      sourceKey: 'made-up/1/mvp',
      seasonId: target.seasonId,
      roundId: target.roundId,
      awardTypeId: target.awardTypeId,
      personId: target.personId,
      teamId: null,
      note: null,
      sortOrder: 0,
    }),
});

registerIsolationCase({
  subject: insertAward,
  // Its id and source key are the target's own: in league B that is its award, found.
  name: "give an award with the target's award id",
  run: (scope, target) =>
    insertAward(scope, {
      id: target.awardId,
      sourceKey: twoLeaguesAwardKey,
      seasonId: target.seasonId,
      roundId: target.roundId,
      awardTypeId: target.awardTypeId,
      personId: target.personId,
      teamId: null,
      note: null,
      sortOrder: 0,
    }),
});

registerIsolationCase({
  subject: seasonNotBinned,
  name: "ask whether the target's season is there",
  run: (scope, target) => seasonNotBinned(scope, target.seasonId),
});

registerIsolationCase({
  subject: contentStore,
  name: "list the scope's award types and kept notes through the store",
  run: async (scope) => [
    await contentStore(scope).listAwardTypes(),
    await contentStore(scope).listKeptNotes(),
  ],
});

registerIsolationCase({
  subject: contentStore,
  name: "find and rename the target's award type through the store",
  run: async (scope, target) => [
    await contentStore(scope).findAwardType(target.awardTypeId),
    await contentStore(scope).renameAwardType(target.awardTypeId, 'Renamed', 1),
  ],
});

registerCommandCase(readAwards, harnessTx, {
  name: "read the league's awards as its owner",
  input: () => ({}),
});

registerCommandCase(renameAwardType, harnessTx, {
  name: "rename the target's award type",
  input: (target) => ({ awardTypeId: target.awardTypeId, name: 'Renamed', version: 1 }),
});

registerIsolationCase({
  subject: clearAwardNoteQuery,
  name: "clear the target's award note",
  run: (scope, target) => clearAwardNoteQuery(scope, target.noteAwardId),
});

registerIsolationCase({
  subject: seasonHoldsAll,
  name: "ask whether the target's round and team are the target's season's",
  run: (scope, target) =>
    seasonHoldsAll(scope, target.seasonId, {
      roundIds: [target.roundId],
      teamIds: [target.teamId],
      personIds: [target.personId],
    }),
});

// Each list alone, so each of its two league filters is the only thing that answers no
// (fence-filter-check: with both lists given, the other filter answered no for it).
registerIsolationCase({
  subject: seasonHoldsAll,
  name: "ask whether the target's round alone is the target's season's",
  run: (scope, target) =>
    seasonHoldsAll(scope, target.seasonId, {
      roundIds: [target.roundId],
      teamIds: [],
      personIds: [],
    }),
});

registerIsolationCase({
  subject: seasonHoldsAll,
  name: "ask whether the target's team alone is the target's season's",
  run: (scope, target) =>
    seasonHoldsAll(scope, target.seasonId, {
      roundIds: [],
      teamIds: [target.teamId],
      personIds: [],
    }),
});

registerIsolationCase({
  subject: seasonHoldsAll,
  name: "ask whether the target's person alone holds a place in the target's season",
  run: (scope, target) =>
    seasonHoldsAll(scope, target.seasonId, {
      roundIds: [],
      teamIds: [],
      personIds: [target.personId],
    }),
});

registerCommandCase(clearAwardNote, harnessTx, {
  name: "clear the target's award's kept note",
  input: (target) => ({ awardId: target.noteAwardId }),
});

registerIsolationCase({
  subject: contentStore,
  name: "clear the target's award note and check its season's parts through the store",
  run: async (scope, target) => [
    await contentStore(scope).clearAwardNote(target.noteAwardId),
    await contentStore(scope).seasonHoldsAll(target.seasonId, {
      roundIds: [target.roundId],
      teamIds: [],
      personIds: [],
    }),
  ],
});

registerCommandCase(bringTransferredAwards, harnessTx, {
  name: "bring awards onto the target's season, round and person",
  input: (target) => ({
    seasonId: target.seasonId,
    types: [],
    awards: [
      {
        id: target.awardId,
        sourceKey: twoLeaguesAwardKey,
        awardTypeId: target.awardTypeId,
        roundId: target.roundId,
        personId: target.personId,
        teamId: null,
        note: null,
        sortOrder: 0,
      },
    ],
  }),
});

// Step 2.305: awards given, changed and removed by hand, and the awards a league gives.
registerIsolationCase({
  subject: listGivenAwards,
  name: "list the target season's awards given for the admin",
  run: (scope, target) => listGivenAwards(scope, target.seasonId),
});

registerIsolationCase({
  subject: findGivenAward,
  name: "find the target's award given",
  run: (scope, target) => findGivenAward(scope, target.awardId),
});

// The shared select both read through (find-given-award.ts and list-given-awards.ts hold no
// league filter of their own): its filter is checked by these, in its own file's run.
registerIsolationCase({
  subject: givenAwards,
  name: "read the target's award given through the shared select",
  run: (scope, target) =>
    givenAwards(scope).where('awards.id', '=', target.awardId).executeTakeFirst(),
});

registerIsolationCase({
  subject: givenAwardOf,
  name: "shape the target's award given read through the shared select",
  run: async (scope, target) => {
    const rows = await givenAwards(scope).where('awards.season_id', '=', target.seasonId).execute();
    return rows.map(givenAwardOf);
  },
});

registerIsolationCase({
  subject: listAwardChoices,
  name: "list the target season's rounds, teams and people for the award pickers",
  run: (scope, target) => listAwardChoices(scope, target.seasonId),
});

registerIsolationCase({
  subject: awardTypeInUse,
  name: "ask whether the target's award type has been given",
  run: (scope, target) => awardTypeInUse(scope, target.awardTypeId),
});

registerIsolationCase({
  subject: removeAwardType,
  name: "remove the target's award type",
  run: (scope, target) => removeAwardType(scope, target.awardTypeId, 1),
});

registerIsolationCase({
  subject: addAwardType,
  name: "add an award type in the scope's own league",
  // The target's award type last, far down the order: a new award type placed after every
  // league's last (the filter taken out) would follow it, not the scope's own last.
  arrange: (inTarget, target) =>
    transactionOf(inTarget)
      .updateTable('award_types')
      .set({ sort_order: 900 })
      .where('league_id', '=', inTarget.leagueId)
      .where('id', '=', target.awardTypeId)
      .execute(),
  run: (scope) => addAwardType(scope, { name: 'Made-up hand award', cadence: 'season' }),
  compareWrites: true,
});

registerIsolationCase({
  subject: insertGivenAward,
  name: "give an award on the target's season and award type",
  run: (scope, target) =>
    insertGivenAward(scope, {
      seasonId: target.seasonId,
      awardTypeId: target.awardTypeId,
      roundId: null,
      personId: null,
      teamId: target.teamId,
    }),
});

registerIsolationCase({
  subject: updateAwardWinner,
  name: "change the target award's winner",
  run: (scope, target) =>
    updateAwardWinner(
      scope,
      target.awardId,
      { roundId: null, personId: null, teamId: target.teamId },
      1,
    ),
});

registerIsolationCase({
  subject: markAwardRemoved,
  name: "remove the target's award given",
  run: (scope, target) => markAwardRemoved(scope, target.awardId, 1),
});

registerCommandCase(readSeasonAwards, harnessTx, {
  name: "read the target season's awards given",
  input: (target) => ({ seasonId: target.seasonId }),
});

registerCommandCase(giveAward, harnessTx, {
  // The target's award type is a weekly one: its round, and a player of the season.
  name: "give an award on the target's season, type, round and person",
  input: (target) => ({
    seasonId: target.seasonId,
    awardTypeId: target.awardTypeId,
    roundId: target.roundId,
    personId: target.personId,
    teamId: null,
  }),
});

registerCommandCase(changeAward, harnessTx, {
  name: "change the target award's winner",
  input: (target) => ({
    awardId: target.awardId,
    version: 1,
    roundId: target.roundId,
    personId: target.personId,
    teamId: null,
  }),
});

registerCommandCase(removeAward, harnessTx, {
  name: "remove the target's award given",
  input: (target) => ({ awardId: target.awardId, version: 1 }),
});

registerCommandCase(removeAwardTypeCommand, harnessTx, {
  name: "remove the target's award type",
  // Its one award given removed first (a fixed time): an award type still given is refused
  // (S-306) in every league alike, which would prove nothing.
  arrange: (inTarget, target) =>
    transactionOf(inTarget)
      .updateTable('awards')
      .set({ removed_at: new Date('2026-01-01T00:00:00Z') })
      .where('league_id', '=', inTarget.leagueId)
      .where('award_type_id', '=', target.awardTypeId)
      .execute(),
  input: (target) => ({ awardTypeId: target.awardTypeId, version: 1 }),
});

registerCommandCase(addAwardTypeCommand, harnessTx, {
  name: 'add an award type in the acting league',
  input: () => ({ name: 'Made-up hand award', cadence: 'season' as const }),
});
