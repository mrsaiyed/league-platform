// The two-league harness's cases for seasons and their rules (step 2.15, T-65): every
// query added for them and every command of the same step. Imported by
// isolation-cases.test-helper.ts, which registers the rest.
import { defaultSeasonRules } from '@srleagues/contracts';
import {
  getSeason,
  setSeasonRosterSettings,
  previewSeasonRules,
  readLeagueSettings,
  setSeasonRules,
  updateSeason as updateSeasonCommand,
  searchByName as searchByNameCommand,
} from '@srleagues/core';
import {
  countPrograms,
  countTimedGames,
  findSeason,
  findSeasonSport,
  listLeagueSeasons,
  searchByName,
  updateSeason,
} from '../queries/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

registerIsolationCase({
  subject: findSeason,
  name: "find the target's season",
  run: (scope, target) => findSeason(scope, target.seasonId),
});

registerIsolationCase({
  subject: findSeasonSport,
  name: "find the target's season with its program's sport (step 2.291)",
  run: (scope, target) => findSeasonSport(scope, target.seasonId),
});

registerIsolationCase({
  subject: listLeagueSeasons,
  name: "list every season staff may be told of, the target's not public yet among them",
  // The target's seeded season is still being set up: listed only to its own league.
  run: (scope) => listLeagueSeasons(scope),
});

registerIsolationCase({
  subject: updateSeason,
  name: "rename the target's season",
  run: (scope, target) => updateSeason(scope, target.seasonId, { name: 'Harness renamed' }, 1),
});

registerIsolationCase({
  subject: countPrograms,
  name: "count the scope's programs",
  run: (scope) => countPrograms(scope),
});

registerIsolationCase({
  subject: countTimedGames,
  name: "count the scope's games with a time (step 2.328)",
  run: (scope) => countTimedGames(scope),
});

registerCommandCase(getSeason, harnessTx, {
  name: "see the target's season",
  input: (target) => ({ seasonId: target.seasonId }),
});

registerCommandCase(readLeagueSettings, harnessTx, {
  name: "read the scope's league settings",
  input: () => ({}),
});

registerCommandCase(updateSeasonCommand, harnessTx, {
  name: "rename the target's season",
  input: (target) => ({ seasonId: target.seasonId, version: 1, name: 'Harness renamed' }),
});

registerCommandCase(setSeasonRules, harnessTx, {
  name: "set the target's season's rules",
  input: (target) => ({
    seasonId: target.seasonId,
    version: 1,
    rules: defaultSeasonRules(),
  }),
});

registerCommandCase(previewSeasonRules, harnessTx, {
  name: "preview new rules for the target's season",
  input: (target) => ({ seasonId: target.seasonId, rules: defaultSeasonRules() }),
});

registerCommandCase(setSeasonRosterSettings, harnessTx, {
  name: "switch on unique jerseys in the target's season",
  input: (target) => ({ seasonId: target.seasonId, version: 1, uniqueJerseys: true }),
});

// The admin home's search box (step 2.129, T-869): words every league's names hold ("Team",
// "Player", "Opponent"), so a query with its league filter taken out would name the target's.
registerIsolationCase({
  subject: searchByName,
  name: "search by name where the target's people, teams and games match",
  run: (scope) => searchByName(scope, 'e', { people: true, teams: 'every', games: 'every' }, 50),
});

registerCommandCase(searchByNameCommand, harnessTx, {
  name: "search by name where the target's people, teams and games match",
  input: () => ({ words: 'e' }),
});
