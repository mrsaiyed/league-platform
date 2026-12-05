// The two-league harness's cases for sponsors (step 2.283, T-65): every sponsors query in
// ../queries, the content store's sponsor half and the content module's sponsor commands,
// run in one league against the other's ids. Imported by isolation-cases.test-helper.ts.
import {
  addSponsor,
  bringTransferredSponsors,
  moveSponsor,
  readSponsors,
  removeSponsor,
  removeSponsorLogo,
  setSponsorLogo,
  sourceTransferId,
  updateSponsor,
} from '@srleagues/core';
import {
  findSponsor,
  insertSponsor,
  insertTransferredSponsor,
  listSeasonSponsors,
  listSponsors,
  listSponsoredSeasons,
  putSponsorLogo,
  removeSponsor as removeSponsorQuery,
  removeSponsorLogo as removeSponsorLogoQuery,
  seasonHoldsDivisions,
  setSponsorOrder,
  updateSponsor as updateSponsorQuery,
} from '../queries/index.ts';
import { contentStore, logosStore } from '../stores/index.ts';
import { madeUpPng } from '../stores/logo-png.test-helper.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import { twoLeaguesSponsorKey } from './two-leagues.test-helper.ts';

const change = { divisionId: null, tier: 'Gold', name: 'Renamed', link: null };

registerIsolationCase({
  subject: listSeasonSponsors,
  name: "list the target season's sponsors for its public pages",
  run: (scope, target) => listSeasonSponsors(scope, target.seasonId),
});

registerIsolationCase({
  subject: listSponsors,
  name: "list the target season's sponsors for League settings",
  run: (scope, target) => listSponsors(scope, target.seasonId),
});

registerIsolationCase({
  subject: listSponsoredSeasons,
  name: 'list the seasons with sponsors',
  run: (scope) => listSponsoredSeasons(scope),
});

registerIsolationCase({
  subject: findSponsor,
  name: "find the target's sponsor",
  run: (scope, target) => findSponsor(scope, target.sponsorId),
});

registerIsolationCase({
  subject: updateSponsorQuery,
  name: "rename the target's sponsor",
  run: (scope, target) => updateSponsorQuery(scope, target.sponsorId, change, 1),
});

registerIsolationCase({
  subject: removeSponsorQuery,
  name: "remove the target's sponsor",
  run: (scope, target) => removeSponsorQuery(scope, target.sponsorId, 1),
});

registerIsolationCase({
  subject: setSponsorOrder,
  name: "move the target's sponsor",
  run: async (scope, target) => {
    await setSponsorOrder(scope, target.sponsorId, 7);
    return findSponsor(scope, target.sponsorId);
  },
});

registerIsolationCase({
  subject: insertSponsor,
  name: "add a sponsor to the target's season",
  run: (scope, target) =>
    insertSponsor(scope, {
      seasonId: target.seasonId,
      divisionId: target.divisionId,
      tier: 'Gold',
      name: 'Made-up',
      link: null,
    }),
});

registerIsolationCase({
  subject: insertTransferredSponsor,
  name: "bring a sponsor onto the target's season and division",
  run: async (scope, target) =>
    insertTransferredSponsor(scope, {
      id: await sourceTransferId(scope.leagueId, 'sponsor', 'made-up-sponsor'),
      sourceKey: 'made-up-sponsor',
      seasonId: target.seasonId,
      divisionId: target.divisionId,
      tier: 'Gold',
      name: 'Made-up',
      sortOrder: 0,
    }),
});

registerIsolationCase({
  subject: insertTransferredSponsor,
  // Its id and source key are the target's own: in league B that is its sponsor, found.
  name: "bring a sponsor with the target's sponsor id",
  run: (scope, target) =>
    insertTransferredSponsor(scope, {
      id: target.sponsorId,
      sourceKey: twoLeaguesSponsorKey,
      seasonId: target.seasonId,
      divisionId: null,
      tier: 'Gold',
      name: 'Made-up',
      sortOrder: 0,
    }),
});

registerIsolationCase({
  subject: seasonHoldsDivisions,
  name: "ask whether the target's division is the target's season's",
  run: (scope, target) => seasonHoldsDivisions(scope, target.seasonId, [target.divisionId]),
});

registerIsolationCase({
  subject: contentStore,
  name: "read, change and move the target's sponsors through the store",
  run: async (scope, target) => {
    const store = contentStore(scope);
    return [
      await store.listSponsors(target.seasonId),
      await store.findSponsor(target.sponsorId),
      await store.updateSponsor(target.sponsorId, change, 1),
      await store.setSponsorOrder(target.sponsorId, 5),
      await store.removeSponsor(target.sponsorId, 1),
      await store.seasonHoldsDivisions(target.seasonId, [target.divisionId]),
    ];
  },
});

registerCommandCase(readSponsors, harnessTx, {
  name: "read the target season's sponsors as its owner",
  input: (target) => ({ seasonId: target.seasonId }),
});

registerCommandCase(addSponsor, harnessTx, {
  name: "add a sponsor to the target's season",
  input: (target) => ({
    seasonId: target.seasonId,
    divisionId: target.divisionId,
    tier: 'Gold',
    name: 'Made-up',
    link: null,
  }),
});

registerCommandCase(updateSponsor, harnessTx, {
  name: "rename the target's sponsor",
  input: (target) => ({ sponsorId: target.sponsorId, ...change, version: 1 }),
});

registerCommandCase(updateSponsor, harnessTx, {
  name: "put the target's sponsor on the target's division",
  input: (target) => ({
    sponsorId: target.sponsorId,
    ...change,
    divisionId: target.divisionId,
    version: 1,
  }),
});

registerCommandCase(removeSponsor, harnessTx, {
  name: "remove the target's sponsor",
  input: (target) => ({ sponsorId: target.sponsorId, version: 1 }),
});

registerCommandCase(moveSponsor, harnessTx, {
  name: "move the target's sponsor",
  input: (target) => ({ sponsorId: target.sponsorId, direction: 'up' as const, version: 1 }),
});

registerCommandCase(bringTransferredSponsors, harnessTx, {
  name: "bring sponsors onto the target's season and division",
  input: (target) => ({
    seasonId: target.seasonId,
    sponsors: [
      {
        id: target.sponsorId,
        sourceKey: twoLeaguesSponsorKey,
        divisionId: target.divisionId,
        tier: 'Gold',
        name: 'Made-up',
        sortOrder: 0,
      },
    ],
  }),
});

// A sponsor's logo (step 2.323, 0065): its two queries, the store's two calls and the two
// commands, aimed at the target's sponsor. The target's sponsor keeps a logo (the seed's),
// so the sponsor reads above would name its id if they read across leagues.
registerIsolationCase({
  subject: putSponsorLogo,
  name: "put a logo on the target's sponsor",
  run: (scope, target) =>
    putSponsorLogo(scope, {
      sponsorId: target.sponsorId,
      png: madeUpPng(8, 8),
      width: 8,
      height: 8,
    }),
});

registerIsolationCase({
  subject: removeSponsorLogoQuery,
  name: "remove the target sponsor's logo",
  run: (scope, target) => removeSponsorLogoQuery(scope, target.sponsorId),
});

registerIsolationCase({
  subject: logosStore,
  name: "put a logo on the target's sponsor through the store",
  run: (scope, target) =>
    logosStore(scope).putSponsor({
      sponsorId: target.sponsorId,
      png: madeUpPng(8, 8),
      width: 8,
      height: 8,
    }),
});

registerIsolationCase({
  subject: logosStore,
  name: "remove the target sponsor's logo through the store",
  run: (scope, target) => logosStore(scope).removeSponsor(target.sponsorId),
});

registerCommandCase(setSponsorLogo, harnessTx, {
  name: "keep a logo for the target's sponsor",
  input: (target) => ({ sponsorId: target.sponsorId, png: madeUpPng(8, 8) }),
});

registerCommandCase(removeSponsorLogo, harnessTx, {
  name: "remove the target sponsor's logo",
  input: (target) => ({ sponsorId: target.sponsorId }),
});
