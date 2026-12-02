// The two-league harness's cases for awards (step 2.282, T-65): every awards query in
// ../queries, the content store and the content module's three commands, run in one league
// against the other's ids. Imported by isolation-cases.test-helper.ts.
import {
  bringTransferredAwards,
  readAwards,
  renameAwardType,
  clearAwardNote,
  sourceTransferId,
} from '@srleagues/core';
import {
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
