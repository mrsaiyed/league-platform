// The two-league harness's cases for logos (step 2.274, T-65): every logo query in
// ../queries and the four logo commands, run in one league against the other's ids.
// Imported by isolation-cases.test-helper.ts.
import { removeLeagueLogo, removeTeamLogo, setLeagueLogo, setTeamLogo } from '@srleagues/core';
import { findLogo, findLogoFile, listLogos, putLogo, removeLogo } from '../queries/index.ts';
import { logosStore } from '../stores/index.ts';
import { madeUpPng } from '../stores/logo-png.test-helper.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

registerIsolationCase({
  subject: findLogo,
  name: "find the target team's logo",
  run: (scope, target) => findLogo(scope, target.teamId),
});

registerIsolationCase({
  subject: findLogoFile,
  name: "read the target's logo file by its id",
  run: (scope, target) => findLogoFile(scope, target.teamLogoId),
});

registerIsolationCase({
  subject: findLogoFile,
  name: "read the target's sponsor logo file by its id",
  run: (scope, target) => findLogoFile(scope, target.sponsorLogoId),
});

registerIsolationCase({
  subject: listLogos,
  name: "list the scope's league's logos",
  run: (scope) => listLogos(scope),
});

registerIsolationCase({
  subject: putLogo,
  name: "put a logo on the target's team",
  run: (scope, target) =>
    putLogo(scope, { teamId: target.teamId, png: madeUpPng(8, 8), width: 8, height: 8 }),
});

registerIsolationCase({
  subject: removeLogo,
  name: "remove the target team's logo",
  run: (scope, target) => removeLogo(scope, target.teamId),
});

// The store core's commands are given: each of its three calls, aimed at the target.
registerIsolationCase({
  subject: logosStore,
  name: "find the target team's logo through the store",
  run: (scope, target) => logosStore(scope).find(target.teamId),
});

registerIsolationCase({
  subject: logosStore,
  name: "put a logo on the target's team through the store",
  run: (scope, target) =>
    logosStore(scope).put({ teamId: target.teamId, png: madeUpPng(8, 8), width: 8, height: 8 }),
});

registerIsolationCase({
  subject: logosStore,
  name: "remove the target team's logo through the store",
  run: (scope, target) => logosStore(scope).remove(target.teamId),
});

registerCommandCase(setTeamLogo, harnessTx, {
  name: "keep a logo for the target's team",
  input: (target) => ({ teamId: target.teamId, png: madeUpPng(8, 8) }),
});

registerCommandCase(removeTeamLogo, harnessTx, {
  name: "remove the target team's logo",
  input: (target) => ({ teamId: target.teamId }),
});

registerCommandCase(setLeagueLogo, harnessTx, {
  name: "keep the league's logo as its owner",
  input: () => ({ png: madeUpPng(16, 16) }),
});

registerCommandCase(removeLeagueLogo, harnessTx, {
  name: "remove the league's logo as its owner",
  input: () => ({}),
});
